/**
 * Gemini, over the REST Interactions API (ARCHITECTURE.md §5). This is the only module that talks
 * to Google: features describe what they need (a prompt, an image, a JSON schema) and get back
 * parsed JSON or a typed AiCallError. Feature code validates the JSON with Zod before using it.
 *
 * - The API key is sent in a header, never in the URL, and never logged.
 * - `store: false`: Google does not keep the interaction (the user's photo) after answering.
 * - Plain fetch, no SDK: one small, testable surface, and no extra dependency.
 */
import { getEnv } from '@/server/config/env';

const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/interactions';
const API_REVISION = '2026-05-20';

export interface AiImage {
  mimeType: string;
  /** Base64, without a data: prefix. */
  data: string;
}

export interface StructuredRequest {
  model: string;
  systemInstruction: string;
  prompt: string;
  image?: AiImage;
  /** Several images, each introduced by a short text label (e.g. "Front photo"). After `image`. */
  images?: { label: string; image: AiImage }[];
  /** JSON Schema the model's answer must follow. */
  schema: Record<string, unknown>;
  maxOutputTokens: number;
  thinkingLevel?: 'minimal' | 'low' | 'medium' | 'high';
  timeoutMs: number;
}

export interface StructuredResult {
  /** The parsed JSON answer. Not yet validated: callers parse it with their own schema. */
  value: unknown;
  usage: { inputTokens?: number; outputTokens?: number };
}

export type AiFailure =
  /** The call took longer than the timeout. */
  | 'timeout'
  /** Gemini rate-limited or ran out of quota (429). */
  | 'rate_limited'
  /** Gemini refused the request (400): e.g. an image it cannot read. */
  | 'rejected'
  /** Our key or project is not allowed (401/403): a configuration problem. */
  | 'unauthorized'
  /** A Gemini or network failure (5xx, connection reset). */
  | 'upstream'
  /** The answer stopped early or was empty. */
  | 'incomplete'
  /** The answer was not JSON. */
  | 'invalid_json';

/** A failed AI call. The message is for logs and carries no user content or secrets. */
export class AiCallError extends Error {
  readonly failure: AiFailure;
  readonly httpStatus?: number;

  constructor(failure: AiFailure, message: string, httpStatus?: number) {
    super(message);
    this.name = 'AiCallError';
    this.failure = failure;
    this.httpStatus = httpStatus;
  }
}

export interface AiClient {
  generateStructured(request: StructuredRequest): Promise<StructuredResult>;
}

type Fetch = typeof fetch;

interface InteractionResponse {
  status?: string;
  steps?: { type?: string; content?: unknown }[];
  output_text?: unknown;
  usage?: { total_input_tokens?: number; total_output_tokens?: number };
}

/** The model's text: every model_output step's text parts, in order. */
export function interactionText(body: InteractionResponse): string {
  const parts: string[] = [];
  for (const step of body.steps ?? []) {
    if (step.type !== 'model_output') continue;
    const content = step.content;
    if (typeof content === 'string') parts.push(content);
    else if (Array.isArray(content)) {
      for (const part of content as { type?: string; text?: unknown }[]) {
        if (typeof part?.text === 'string' && (part.type === undefined || part.type === 'text')) {
          parts.push(part.text);
        }
      }
    }
  }
  if (parts.length === 0 && typeof body.output_text === 'string') parts.push(body.output_text);
  return parts.join('');
}

function failureForStatus(status: number): AiFailure {
  if (status === 429) return 'rate_limited';
  if (status === 401 || status === 403) return 'unauthorized';
  if (status === 400 || status === 404 || status === 413 || status === 422) return 'rejected';
  return 'upstream';
}

export function createGeminiClient(apiKey: string, fetchImpl: Fetch = fetch): AiClient {
  return {
    async generateStructured(request) {
      const input: Record<string, unknown>[] = [{ type: 'text', text: request.prompt }];
      if (request.image) {
        input.push({
          type: 'image',
          mime_type: request.image.mimeType,
          data: request.image.data,
        });
      }
      for (const { label, image } of request.images ?? []) {
        input.push({ type: 'text', text: label });
        input.push({ type: 'image', mime_type: image.mimeType, data: image.data });
      }
      const body = {
        model: request.model,
        system_instruction: request.systemInstruction,
        input,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: request.schema,
        },
        generation_config: {
          max_output_tokens: request.maxOutputTokens,
          ...(request.thinkingLevel ? { thinking_level: request.thinkingLevel } : {}),
        },
        store: false,
      };

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), request.timeoutMs);
      let response: Response;
      try {
        response = await fetchImpl(ENDPOINT, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-goog-api-key': apiKey,
            'api-revision': API_REVISION,
          },
          body: JSON.stringify(body),
          signal: controller.signal,
        });
      } catch {
        // The fetch error can include the request; only its kind is reported.
        throw controller.signal.aborted
          ? new AiCallError('timeout', `Gemini did not answer within ${request.timeoutMs} ms`)
          : new AiCallError('upstream', 'Could not reach Gemini');
      } finally {
        clearTimeout(timer);
      }

      if (!response.ok) {
        // The error body is not read into logs: it may echo parts of the request.
        throw new AiCallError(
          failureForStatus(response.status),
          `Gemini answered HTTP ${response.status}`,
          response.status,
        );
      }

      let parsed: InteractionResponse;
      try {
        parsed = (await response.json()) as InteractionResponse;
      } catch {
        throw new AiCallError('upstream', 'Gemini sent a response that is not JSON');
      }
      if (parsed.status === 'failed' || parsed.status === 'cancelled') {
        throw new AiCallError('upstream', `Gemini interaction ${parsed.status}`);
      }
      if (parsed.status === 'incomplete') {
        throw new AiCallError('incomplete', 'Gemini stopped before finishing its answer');
      }

      const text = interactionText(parsed).trim();
      if (!text) throw new AiCallError('incomplete', 'Gemini returned no answer');
      let value: unknown;
      try {
        value = JSON.parse(text);
      } catch {
        throw new AiCallError('invalid_json', 'Gemini answer is not valid JSON');
      }
      return {
        value,
        usage: {
          inputTokens: parsed.usage?.total_input_tokens,
          outputTokens: parsed.usage?.total_output_tokens,
        },
      };
    },
  };
}

let client: AiClient | null | undefined;

/** The configured AI client, or null when GEMINI_API_KEY is not set. */
export function getAiClient(): AiClient | null {
  if (client === undefined) {
    const ai = getEnv().ai;
    client = ai ? createGeminiClient(ai.apiKey) : null;
  }
  return client;
}

/** Test helper: replace the client (null = not configured, undefined = rebuild from env). */
export function setAiClient(next: AiClient | null | undefined): void {
  client = next;
}
