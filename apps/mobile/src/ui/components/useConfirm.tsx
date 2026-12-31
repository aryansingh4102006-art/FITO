/**
 * A screen-local, promise-based way to show a ConfirmDialog, in place of
 * `Alert.alert(title, message, [cancel, destructive])`:
 *
 *   const { confirm, dialog } = useConfirm();
 *   const remove = async () => {
 *     if (await confirm({ title: 'Delete this photo?', confirmLabel: 'Delete' })) doDelete();
 *   };
 *   return <Screen>…{dialog}</Screen>;
 *
 * `confirm` resolves true on confirm and false on cancel (Cancel, Back, the backdrop). It never
 * rejects, so `void confirm(...)` cannot cause an unhandled rejection. Without `action`, the dialog
 * closes at once on confirm, like the system Alert. With `action`, `onError` is required too, and
 * the dialog stays open and busy while the action runs: it resolves true when the action succeeds.
 * When the action fails (rejects or throws), the dialog closes, `onError` is called once with the
 * error, and `confirm` resolves false. The dialog never stays busy. If `onError` itself throws,
 * that error is caught and logged, and `confirm` still resolves false.
 *
 * One dialog at a time. A new `confirm` call while one is waiting replaces it (the old request
 * resolves false); while an action is running, a new call resolves false at once. On unmount a
 * waiting request resolves false; a running action still settles its request with its outcome,
 * without touching the unmounted screen's state.
 */
import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react';
import { ConfirmDialog, type ConfirmDialogProps } from './ConfirmDialog';

type DialogOptions = Omit<ConfirmDialogProps, 'visible' | 'onConfirm' | 'onCancel' | 'busy'>;

/** `action` and `onError` come together or not at all, so every failure has a handler. */
export type ConfirmOptions = DialogOptions &
  (
    | { action?: undefined; onError?: undefined }
    | {
        /** Runs while the dialog shows busy. */
        action: () => unknown;
        /** Called once, after the dialog closes, when `action` rejects or throws. */
        onError: (error: unknown) => void;
      }
  );

interface Request {
  options: ConfirmOptions;
  resolve: (confirmed: boolean) => void;
}

export interface UseConfirm {
  confirm: (options: ConfirmOptions) => Promise<boolean>;
  /** Render once in the screen; null while no confirmation is open. */
  dialog: ReactElement | null;
}

export function useConfirm(): UseConfirm {
  const [request, setRequest] = useState<Request | null>(null);
  const [busy, setBusy] = useState(false);
  const current = useRef<Request | null>(null);
  const running = useRef(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      const waiting = current.current;
      // A running action settles its own request; only a request still waiting is answered here.
      if (waiting && !running.current) {
        current.current = null;
        waiting.resolve(false);
      }
    };
  }, []);

  /** Ends `req` (if it is still the open one) and closes the dialog. */
  const finish = useCallback((req: Request, settle: () => void) => {
    if (current.current !== req) return;
    current.current = null;
    running.current = false;
    if (mounted.current) {
      setRequest(null);
      setBusy(false);
    }
    settle();
  }, []);

  const confirm = useCallback(
    (options: ConfirmOptions) =>
      new Promise<boolean>((resolve) => {
        if (running.current) {
          resolve(false);
          return;
        }
        const previous = current.current;
        const req: Request = { options, resolve };
        current.current = req;
        if (previous) previous.resolve(false);
        if (mounted.current) {
          setBusy(false);
          setRequest(req);
        } else {
          current.current = null;
          resolve(false);
        }
      }),
    [],
  );

  const onCancel = useCallback(() => {
    const req = current.current;
    if (!req || running.current) return;
    finish(req, () => req.resolve(false));
  }, [finish]);

  const onConfirm = useCallback(() => {
    const req = current.current;
    if (!req || running.current) return;
    const options = req.options;
    if (!options.action) {
      finish(req, () => req.resolve(true));
      return;
    }
    const { action, onError } = options;
    running.current = true;
    setBusy(true);
    let outcome: Promise<unknown>;
    try {
      outcome = Promise.resolve(action());
    } catch (error) {
      outcome = Promise.reject(error);
    }
    outcome.then(
      () => finish(req, () => req.resolve(true)),
      (error: unknown) =>
        finish(req, () => {
          try {
            onError(error);
          } catch (handlerError) {
            console.error('useConfirm: onError threw', handlerError);
          }
          req.resolve(false);
        }),
    );
  }, [finish]);

  const dialog = request ? (
    <ConfirmDialog
      {...withoutAction(request.options)}
      visible
      busy={busy}
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  ) : null;

  return { confirm, dialog };
}

function withoutAction({ action: _action, onError: _onError, ...props }: ConfirmOptions) {
  return props;
}
