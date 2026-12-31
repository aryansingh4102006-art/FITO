import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { colors } from '@/theme';
import {
  CONFIRM_REPEAT_GUARD_MS,
  ConfirmDialog,
  DESTRUCTIVE_CONFIRM_HINT,
  useConfirm,
  type ConfirmDialogProps,
  type UseConfirm,
} from '@/ui';

/** A promise with its settle functions, to hold an action open. */
function deferred<T = void>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const flat = (style: unknown) => StyleSheet.flatten(style as never) as Record<string, unknown>;
/** Pressable style is a function of state; read it unpressed. */
const pressableStyle = (testID: string) => {
  const style = screen.getByTestId(testID).props.style as unknown;
  return flat(typeof style === 'function' ? style({ pressed: false }) : style);
};

const base: ConfirmDialogProps = {
  visible: true,
  title: 'Delete this photo?',
  message: 'It is permanently deleted from your timeline.',
  confirmLabel: 'Delete',
  cancelLabel: 'Keep it',
  onConfirm: jest.fn(),
  onCancel: jest.fn(),
};

const props = (over: Partial<ConfirmDialogProps> = {}): ConfirmDialogProps => ({
  ...base,
  onConfirm: jest.fn(),
  onCancel: jest.fn(),
  ...over,
});

/** The backdrop sits beside the modal card, so screen readers (and default queries) skip it. */
const HIDDEN = { includeHiddenElements: true } as const;

const backButton = () => fireEvent(screen.getByTestId('confirm-dialog'), 'requestClose');

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('ConfirmDialog: appearance and existing behaviour', () => {
  it('renders nothing while hidden', async () => {
    await render(<ConfirmDialog {...props({ visible: false })} />);
    expect(screen.queryByTestId('confirm-dialog')).toBeNull();
  });

  it('keeps the destructive look and test IDs by default (existing callers)', async () => {
    await render(<ConfirmDialog {...props()} testID="delete-dialog" />);
    expect(screen.getByTestId('delete-dialog-title')).toHaveTextContent('Delete this photo?');
    expect(screen.getByTestId('delete-dialog-message')).toHaveTextContent(
      'It is permanently deleted from your timeline.',
    );
    expect(screen.getByTestId('delete-dialog-cancel')).toHaveTextContent('Keep it');
    expect(screen.getByTestId('delete-dialog-confirm')).toHaveTextContent('Delete');
    expect(screen.getByTestId('delete-dialog-backdrop', HIDDEN)).toBeOnTheScreen();
    expect(pressableStyle('delete-dialog-confirm').backgroundColor).toBe(colors.warning);
    expect(pressableStyle('delete-dialog-cancel')).toMatchObject({
      backgroundColor: colors.bg,
      borderColor: colors.borderStrong,
    });
    expect(flat(screen.getByTestId('delete-dialog-card').props.style).borderColor).toBe(
      colors.warningBorder,
    );
    expect(screen.getByTestId('delete-dialog-confirm').props.accessibilityHint).toBe(
      DESTRUCTIVE_CONFIRM_HINT,
    );
  });

  it('defaults the cancel label to Cancel', async () => {
    const { cancelLabel: _omit, ...rest } = props();
    await render(<ConfirmDialog {...rest} />);
    expect(screen.getByTestId('confirm-dialog-cancel')).toHaveTextContent('Cancel');
  });

  it('has a distinct lime default tone with no deletion hint', async () => {
    await render(<ConfirmDialog {...props({ tone: 'default', confirmLabel: 'Continue' })} />);
    expect(pressableStyle('confirm-dialog-confirm').backgroundColor).toBe(colors.primary);
    expect(flat(screen.getByTestId('confirm-dialog-card').props.style).borderColor).toBe(
      colors.primaryBorder,
    );
    expect(screen.getByTestId('confirm-dialog-confirm').props.accessibilityHint).toBeUndefined();
    expect(colors.primary).not.toBe(colors.warning);
  });

  it('uses a custom confirm hint when given', async () => {
    await render(<ConfirmDialog {...props({ confirmHint: 'Removes the goal only' })} />);
    expect(screen.getByTestId('confirm-dialog-confirm').props.accessibilityHint).toBe(
      'Removes the goal only',
    );
  });

  it('allows a dialog without a message', async () => {
    await render(<ConfirmDialog {...props({ message: undefined, title: 'Remove this set?' })} />);
    expect(screen.getByTestId('confirm-dialog-title')).toHaveTextContent('Remove this set?');
    expect(screen.queryByTestId('confirm-dialog-message')).toBeNull();
  });

  it('is accessible: modal card, header title, labelled buttons', async () => {
    await render(<ConfirmDialog {...props()} />);
    expect(screen.getByTestId('confirm-dialog-card').props.accessibilityViewIsModal).toBe(true);
    expect(screen.getByRole('header')).toHaveTextContent('Delete this photo?');
    expect(screen.getByRole('button', { name: 'Keep it' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Delete' })).toBeOnTheScreen();
    const backdrop = screen.getByTestId('confirm-dialog-backdrop', HIDDEN);
    expect(backdrop.props.importantForAccessibility).toBe('no');
    expect(backdrop).not.toBeVisible();
    expect(screen.queryByTestId('confirm-dialog-backdrop')).toBeNull();
  });

  it('keeps a long message in a scroll view with wrapping buttons', async () => {
    const long = 'Every progress photo is permanently deleted. '.repeat(40);
    await render(<ConfirmDialog {...props({ message: long })} />);
    const message = screen.getByTestId('confirm-dialog-message');
    let node = message.parent;
    let scrolls = false;
    while (node) {
      if ((node.type as unknown) === 'RCTScrollView') scrolls = true;
      node = node.parent;
    }
    expect(scrolls).toBe(true);
    expect(message).toHaveTextContent(long.trim());
    expect(flat(screen.getByTestId('confirm-dialog-card').props.style)).toMatchObject({
      maxHeight: '90%',
      maxWidth: 400,
    });
    expect(pressableStyle('confirm-dialog-confirm')).toMatchObject({ flexBasis: 120, flexGrow: 1 });
  });
});

describe('ConfirmDialog: cancel paths', () => {
  it('Cancel, the backdrop and Android Back each cancel', async () => {
    const p = props();
    await render(<ConfirmDialog {...p} />);
    await fireEvent.press(screen.getByTestId('confirm-dialog-cancel'));
    await fireEvent.press(screen.getByTestId('confirm-dialog-backdrop', HIDDEN));
    await backButton();
    expect(p.onCancel).toHaveBeenCalledTimes(3);
    expect(p.onConfirm).not.toHaveBeenCalled();
  });
});

describe('ConfirmDialog: repeated taps and busy', () => {
  it('handles a double tap once (synchronous confirm)', async () => {
    const p = props();
    await render(<ConfirmDialog {...p} />);
    await fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));
    await fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));
    expect(p.onConfirm).toHaveBeenCalledTimes(1);
  });

  it('accepts an onConfirm that returns a non-promise value, as existing callers do', async () => {
    // LocalDataScreen passes `() => target && void remove(target)`, which can return null.
    const onConfirm = jest.fn(() => null);
    await render(<ConfirmDialog {...props({ onConfirm })} />);
    await fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('confirm-dialog-busy')).toBeNull();
  });

  it('never stays locked after a synchronous confirm that left it open', async () => {
    jest.useFakeTimers();
    const p = props();
    await render(<ConfirmDialog {...p} />);
    await fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));
    await act(async () => {
      jest.advanceTimersByTime(CONFIRM_REPEAT_GUARD_MS);
    });
    await fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));
    expect(p.onConfirm).toHaveBeenCalledTimes(2);
  });

  it('accepts a new confirm as soon as it is closed and reopened', async () => {
    const p = props();
    const view = await render(<ConfirmDialog {...p} />);
    await fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));
    await view.rerender(<ConfirmDialog {...p} visible={false} />);
    await view.rerender(<ConfirmDialog {...p} visible />);
    await fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));
    expect(p.onConfirm).toHaveBeenCalledTimes(2);
  });

  it('is busy while a returned promise runs, ignoring every input, then accepts again', async () => {
    const work = deferred();
    const onConfirm = jest.fn(() => work.promise);
    const p = props({ onConfirm });
    await render(<ConfirmDialog {...p} />);

    await fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));
    expect(screen.getByTestId('confirm-dialog-busy')).toBeOnTheScreen();
    expect(screen.getByTestId('confirm-dialog-confirm').props.accessibilityState).toMatchObject({
      busy: true,
      disabled: true,
    });
    expect(screen.getByTestId('confirm-dialog-cancel').props.accessibilityState).toMatchObject({
      disabled: true,
    });

    await fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));
    await fireEvent.press(screen.getByTestId('confirm-dialog-cancel'));
    await fireEvent.press(screen.getByTestId('confirm-dialog-backdrop', HIDDEN));
    await backButton();
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(p.onCancel).not.toHaveBeenCalled();

    await act(async () => work.resolve());
    expect(screen.queryByTestId('confirm-dialog-busy')).toBeNull();
    expect(screen.getByTestId('confirm-dialog-confirm')).toHaveTextContent('Delete');
    await fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));
    expect(onConfirm).toHaveBeenCalledTimes(2);
  });

  it('a rejected promise ends busy, is not rethrown, and allows a retry', async () => {
    const work = deferred();
    const onConfirm = jest.fn(() => work.promise);
    const p = props({ onConfirm });
    await render(<ConfirmDialog {...p} />);
    await fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));
    expect(screen.getByTestId('confirm-dialog-busy')).toBeOnTheScreen();

    await act(async () => work.reject(new Error('offline')));
    expect(screen.queryByTestId('confirm-dialog-busy')).toBeNull();
    await fireEvent.press(screen.getByTestId('confirm-dialog-cancel'));
    expect(p.onCancel).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));
    expect(onConfirm).toHaveBeenCalledTimes(2);
  });

  it('a parent-held busy blocks confirm and every cancel path', async () => {
    const p = props({ busy: true });
    await render(<ConfirmDialog {...p} />);
    expect(screen.getByTestId('confirm-dialog-busy')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));
    await fireEvent.press(screen.getByTestId('confirm-dialog-cancel'));
    await fireEvent.press(screen.getByTestId('confirm-dialog-backdrop', HIDDEN));
    await backButton();
    expect(p.onConfirm).not.toHaveBeenCalled();
    expect(p.onCancel).not.toHaveBeenCalled();
  });

  it('a synchronous throw propagates and does not lock the dialog', async () => {
    let calls = 0;
    const onConfirm = jest.fn(() => {
      calls += 1;
      if (calls === 1) throw new Error('boom');
    });
    await render(<ConfirmDialog {...props({ onConfirm })} />);
    const confirm = screen.getByTestId('confirm-dialog-confirm');
    await expect(fireEvent.press(confirm)).rejects.toThrow('boom');
    await fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));
    expect(onConfirm).toHaveBeenCalledTimes(2);
  });

  it('unmounting while a promise runs updates nothing afterwards', async () => {
    const errors = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const work = deferred();
    const view = await render(<ConfirmDialog {...props({ onConfirm: () => work.promise })} />);
    await fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));
    await view.unmount();
    await act(async () => work.resolve());
    expect(errors).not.toHaveBeenCalled();
  });
});

describe('useConfirm', () => {
  let api: UseConfirm;
  function Host() {
    api = useConfirm();
    return api.dialog;
  }

  const defaultOptions = { title: 'Delete this plan?', confirmLabel: 'Delete', testID: 'plan' };

  /** Opens a request; returns its pending answer (wrapped, so awaiting `open` does not wait for it). */
  const open = async (options: Parameters<UseConfirm['confirm']>[0] = defaultOptions) => {
    let result!: Promise<boolean>;
    await act(async () => {
      result = api.confirm(options);
    });
    return { result };
  };

  it('shows nothing until asked', async () => {
    await render(<Host />);
    expect(api.dialog).toBeNull();
    expect(screen.queryByTestId('plan')).toBeNull();
  });

  it('resolves true on confirm and closes', async () => {
    await render(<Host />);
    const { result } = await open();
    expect(screen.getByTestId('plan-title')).toHaveTextContent('Delete this plan?');
    await fireEvent.press(screen.getByTestId('plan-confirm'));
    await expect(result).resolves.toBe(true);
    expect(screen.queryByTestId('plan')).toBeNull();
  });

  it.each([
    ['Cancel', () => fireEvent.press(screen.getByTestId('plan-cancel'))],
    ['the backdrop', () => fireEvent.press(screen.getByTestId('plan-backdrop', HIDDEN))],
    ['Android Back', () => fireEvent(screen.getByTestId('plan'), 'requestClose')],
  ])('resolves false on %s and closes', async (_name, dismiss) => {
    await render(<Host />);
    const { result } = await open();
    await dismiss();
    await expect(result).resolves.toBe(false);
    expect(screen.queryByTestId('plan')).toBeNull();
  });

  it('keeps the dialog busy while an action runs, then resolves true; double taps run it once', async () => {
    await render(<Host />);
    const work = deferred();
    const action = jest.fn(() => work.promise);
    const onError = jest.fn();
    const { result } = await open({ ...defaultOptions, action, onError });
    await fireEvent.press(screen.getByTestId('plan-confirm'));
    await fireEvent.press(screen.getByTestId('plan-confirm'));
    expect(action).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('plan-busy')).toBeOnTheScreen();

    await fireEvent.press(screen.getByTestId('plan-cancel'));
    await fireEvent(screen.getByTestId('plan'), 'requestClose');
    expect(screen.getByTestId('plan')).toBeOnTheScreen();

    await act(async () => work.resolve());
    await expect(result).resolves.toBe(true);
    expect(onError).not.toHaveBeenCalled();
    expect(screen.queryByTestId('plan')).toBeNull();
  });

  it('never rejects: a failing action closes, calls onError once and resolves false', async () => {
    await render(<Host />);
    const work = deferred();
    const onError = jest.fn();
    const { result } = await open({ ...defaultOptions, action: () => work.promise, onError });
    await fireEvent.press(screen.getByTestId('plan-confirm'));
    expect(screen.getByTestId('plan-busy')).toBeOnTheScreen();
    const failure = new Error('offline');
    await act(async () => work.reject(failure));
    await expect(result).resolves.toBe(false);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledWith(failure);
    expect(screen.queryByTestId('plan')).toBeNull();

    // Usable again afterwards.
    const { result: next } = await open();
    await fireEvent.press(screen.getByTestId('plan-confirm'));
    await expect(next).resolves.toBe(true);
  });

  it('never rejects when the action throws synchronously', async () => {
    await render(<Host />);
    const failure = new Error('bad input');
    const onError = jest.fn();
    const { result } = await open({
      ...defaultOptions,
      action: () => {
        throw failure;
      },
      onError,
    });
    await fireEvent.press(screen.getByTestId('plan-confirm'));
    await expect(result).resolves.toBe(false);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledWith(failure);
    expect(screen.queryByTestId('plan')).toBeNull();
  });

  it('is no longer busy when onError runs, so a follow-up confirm can open', async () => {
    await render(<Host />);
    let followUp!: Promise<boolean>;
    const { result } = await open({
      ...defaultOptions,
      action: () => Promise.reject(new Error('offline')),
      onError: () => {
        followUp = api.confirm({ ...defaultOptions, title: 'Try again?' });
      },
    });
    await fireEvent.press(screen.getByTestId('plan-confirm'));
    await expect(result).resolves.toBe(false);
    expect(screen.getByTestId('plan-title')).toHaveTextContent('Try again?');
    expect(screen.queryByTestId('plan-busy')).toBeNull();
    await fireEvent.press(screen.getByTestId('plan-cancel'));
    await expect(followUp).resolves.toBe(false);
  });

  it('an onError that throws is caught and logged; confirm still resolves false', async () => {
    const errors = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    await render(<Host />);
    const handlerFailure = new Error('handler broke');
    const { result } = await open({
      ...defaultOptions,
      action: () => Promise.reject(new Error('offline')),
      onError: () => {
        throw handlerFailure;
      },
    });
    await fireEvent.press(screen.getByTestId('plan-confirm'));
    await expect(result).resolves.toBe(false);
    expect(errors).toHaveBeenCalledWith('useConfirm: onError threw', handlerFailure);
    expect(screen.queryByTestId('plan')).toBeNull();
    errors.mockRestore();
  });

  // Jest fails a test when a promise rejection goes unhandled (checked against the earlier,
  // rejecting version of the hook), so this passing shows `void confirm(...)` is safe.
  it('a fire-and-forget confirm with a failing action raises no unhandled rejection', async () => {
    await render(<Host />);
    const onError = jest.fn();
    await act(async () => {
      void api.confirm({
        ...defaultOptions,
        action: () => Promise.reject(new Error('offline')),
        onError,
      });
    });
    await fireEvent.press(screen.getByTestId('plan-confirm'));
    await act(async () => new Promise((done) => setTimeout(done, 0)));
    expect(onError).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('plan')).toBeNull();
  });

  it('requires onError whenever an action is given (type check)', () => {
    const typed = (options: Parameters<UseConfirm['confirm']>[0]) => options;
    // @ts-expect-error: an action without onError does not type-check.
    typed({ ...defaultOptions, action: () => undefined });
    // @ts-expect-error: onError without an action does not type-check.
    typed({ ...defaultOptions, onError: () => undefined });
    expect(
      typed({ ...defaultOptions, action: () => undefined, onError: () => undefined }),
    ).toBeTruthy();
  });

  it('a new request replaces a waiting one, which resolves false', async () => {
    await render(<Host />);
    const { result: first } = await open();
    const { result: second } = await open({ ...defaultOptions, title: 'Delete this workout?' });
    await expect(first).resolves.toBe(false);
    expect(screen.getByTestId('plan-title')).toHaveTextContent('Delete this workout?');
    await fireEvent.press(screen.getByTestId('plan-confirm'));
    await expect(second).resolves.toBe(true);
  });

  it('a request made while an action runs resolves false at once', async () => {
    await render(<Host />);
    const work = deferred();
    const { result: first } = await open({
      ...defaultOptions,
      action: () => work.promise,
      onError: jest.fn(),
    });
    await fireEvent.press(screen.getByTestId('plan-confirm'));
    const { result: second } = await open({ ...defaultOptions, title: 'Something else?' });
    await expect(second).resolves.toBe(false);
    expect(screen.getByTestId('plan-title')).toHaveTextContent('Delete this plan?');
    await act(async () => work.resolve());
    await expect(first).resolves.toBe(true);
  });

  it('unmounting resolves a waiting request false', async () => {
    const view = await render(<Host />);
    const { result } = await open();
    await view.unmount();
    await expect(result).resolves.toBe(false);
  });

  it('unmounting during an action settles with its outcome and updates nothing', async () => {
    const errors = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const view = await render(<Host />);
    const work = deferred();
    const { result } = await open({
      ...defaultOptions,
      action: () => work.promise,
      onError: jest.fn(),
    });
    await fireEvent.press(screen.getByTestId('plan-confirm'));
    await view.unmount();
    await act(async () => work.resolve());
    await expect(result).resolves.toBe(true);
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();
  });

  it('unmounting during a failing action still calls onError and resolves false', async () => {
    const errors = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const view = await render(<Host />);
    const work = deferred();
    const onError = jest.fn();
    const { result } = await open({ ...defaultOptions, action: () => work.promise, onError });
    await fireEvent.press(screen.getByTestId('plan-confirm'));
    await view.unmount();
    const failure = new Error('offline');
    await act(async () => work.reject(failure));
    await expect(result).resolves.toBe(false);
    expect(onError).toHaveBeenCalledWith(failure);
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();
  });

  it('a request after unmount resolves false', async () => {
    const view = await render(<Host />);
    const { confirm } = api;
    await view.unmount();
    await expect(confirm(defaultOptions)).resolves.toBe(false);
  });

  it('uses the lime tone and labels it is given', async () => {
    await render(<Host />);
    const { result } = await open({ ...defaultOptions, tone: 'default', cancelLabel: 'Not now' });
    expect(pressableStyle('plan-confirm').backgroundColor).toBe(colors.primary);
    expect(screen.getByTestId('plan-cancel')).toHaveTextContent('Not now');
    await fireEvent.press(screen.getByTestId('plan-cancel'));
    await expect(result).resolves.toBe(false);
  });
});
