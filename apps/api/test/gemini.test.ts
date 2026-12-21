import { describe, expect, it } from 'vitest';
import { AiCallError, createGeminiClient, interactionText } from '@/server/ai/gemini';

const KEY = 'test-key-0123456789abcdefghij';
const REQUEST = {
  model: 'gemini-3.6-flash',
  systemInstruction: 'system',
  prompt: 'prompt',
  image: { mimeType: 'image/jpeg', data: 'aGVsbG8=' },
  schema: { type: 'object' },
  maxOutputTokens: 1000,
  thinkingLevel: 'low' as const,
  timeoutMs: 1000,
};

function fakeFetch(respond: () => Response | Promise<Response>) {
  const calls: { url: string; init: RequestInit }[] = [];
  const impl = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    return respond();
  }) as typeof fetch;
  return { impl, calls };
}

const answer = (value: unknown, extra: Record<string, unknown> = {}) =>
  Response.json({
    id: 'i1',
    status: 'completed',
    steps: [
      { type: 'thought', signature: 'x' },
      { type: 'model_output', content: [{ type: 'text', text: JSON.stringify(value) }] },
    ],
    usage: { total_input_tokens: 900, total_output_tokens: 120 },
    ...extra,
  });

describe('Gemini client', () => {
  it('sends the image inline with a JSON schema, keeps the key in a header and disables storage', async () => {
    const { impl, calls } = fakeFetch(() => answer({ ok: true }));
    const result = await createGeminiClient(KEY, impl).generateStructured(REQUEST);
    expect(result).toEqual({ value: { ok: true }, usage: { inputTokens: 900, outputTokens: 120 } });

    const [{ url, init }] = calls as [{ url: string; init: RequestInit }];
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/interactions');
    expect(url).not.toContain(KEY);
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe(KEY);
    const body = JSON.parse(String(init.body));
    expect(body).toMatchObject({
      model: 'gemini-3.6-flash',
      system_instruction: 'system',
      store: false,
      response_format: { type: 'text', mime_type: 'application/json', schema: { type: 'object' } },
      generation_config: { max_output_tokens: 1000, thinking_level: 'low' },
    });
    expect(body.input).toEqual([
      { type: 'text', text: 'prompt' },
      { type: 'image', mime_type: 'image/jpeg', data: 'aGVsbG8=' },
    ]);
  });

  it('sends several labelled images in order, with storage still disabled', async () => {
    const { impl, calls } = fakeFetch(() => answer({ ok: true }));
    await createGeminiClient(KEY, impl).generateStructured({
      ...REQUEST,
      image: undefined,
      images: [
        { label: 'Front photo', image: { mimeType: 'image/jpeg', data: 'ZnJvbnQ=' } },
        { label: 'Side photo', image: { mimeType: 'image/jpeg', data: 'c2lkZQ==' } },
      ],
    });
    const body = JSON.parse(String(calls[0]?.init.body));
    expect(body.store).toBe(false);
    expect(body.input).toEqual([
      { type: 'text', text: 'prompt' },
      { type: 'text', text: 'Front photo' },
      { type: 'image', mime_type: 'image/jpeg', data: 'ZnJvbnQ=' },
      { type: 'text', text: 'Side photo' },
      { type: 'image', mime_type: 'image/jpeg', data: 'c2lkZQ==' },
    ]);
  });

  it('reads text from model output steps in either content form', () => {
    expect(
      interactionText({
        steps: [
          { type: 'user_input', content: 'ignored' },
          { type: 'model_output', content: '{"a":' },
          { type: 'model_output', content: [{ type: 'text', text: '1}' }] },
        ],
      }),
    ).toBe('{"a":1}');
    expect(interactionText({ output_text: '{}' })).toBe('{}');
  });

  it.each([
    [400, 'rejected'],
    [403, 'unauthorized'],
    [429, 'rate_limited'],
    [500, 'upstream'],
    [503, 'upstream'],
  ] as const)('maps HTTP %i to %s without reading the error body', async (status, failure) => {
    const { impl } = fakeFetch(
      () => new Response(JSON.stringify({ error: { message: 'secret echo' } }), { status }),
    );
    const error = await createGeminiClient(KEY, impl)
      .generateStructured(REQUEST)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AiCallError);
    expect(error).toMatchObject({ failure, httpStatus: status });
    expect(String((error as Error).message)).not.toContain('secret echo');
  });

  it('reports incomplete, empty and non-JSON answers', async () => {
    const run = (response: () => Response) =>
      createGeminiClient(KEY, fakeFetch(response).impl)
        .generateStructured(REQUEST)
        .catch((e: AiCallError) => e.failure);
    expect(await run(() => answer({}, { status: 'incomplete' }))).toBe('incomplete');
    expect(await run(() => Response.json({ status: 'completed', steps: [] }))).toBe('incomplete');
    expect(await run(() => Response.json({ status: 'failed' }))).toBe('upstream');
    expect(
      await run(() =>
        Response.json({
          status: 'completed',
          steps: [{ type: 'model_output', content: [{ type: 'text', text: 'not json' }] }],
        }),
      ),
    ).toBe('invalid_json');
  });

  it('times out and reports network failures without the request', async () => {
    // Never answers; the abort signal rejects it, as the real fetch does.
    const abortable = (async (_url: string | URL | Request, init?: RequestInit) =>
      new Promise<Response>((_, reject) =>
        init?.signal?.addEventListener('abort', () => reject(new Error('aborted'))),
      )) as typeof fetch;
    const timeout = await createGeminiClient(KEY, abortable)
      .generateStructured({ ...REQUEST, timeoutMs: 20 })
      .catch((e: AiCallError) => e);
    expect(timeout).toMatchObject({ failure: 'timeout' });

    const offline = (async () => {
      throw new Error(`connect ECONNREFUSED with ${KEY}`);
    }) as typeof fetch;
    const network = await createGeminiClient(KEY, offline)
      .generateStructured(REQUEST)
      .catch((e: AiCallError) => e);
    expect(network).toMatchObject({ failure: 'upstream' });
    expect((network as AiCallError).message).not.toContain(KEY);
  });
});
