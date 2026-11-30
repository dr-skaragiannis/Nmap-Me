// React wrappers for the Sakuga VFX custom elements loaded in index.html
// (sakuga-button, sakuga-progress, sakuga-toast). Attributes and listeners are
// set through refs, because React 18 passes unknown props to custom elements as
// strings (disabled={false} would still disable).
import { forwardRef, useEffect, useImperativeHandle, useRef, type ReactNode } from 'react';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace JSX {
    interface IntrinsicElements {
      'sakuga-button': { ref?: React.Ref<HTMLElement>; children?: ReactNode; class?: string };
      'sakuga-progress': { ref?: React.Ref<HTMLElement>; class?: string };
      'sakuga-toast': { ref?: React.Ref<HTMLElement>; class?: string };
    }
  }
}

type ButtonEl = HTMLElement & { done?: (ms?: number) => void; impact?: () => void; disabled: boolean };

interface ButtonProps { children: string; onClick?: () => void; disabled?: boolean; secondary?: boolean; type?: 'submit' }

/** A primary call to action that lands like an impact frame. */
// key: the element reads its label when it connects, so a new label needs a new element.
export const SkButton = (p: ButtonProps) => <SkButtonEl key={p.children} {...p} />;

function SkButtonEl({ children, onClick, disabled, secondary, type }: ButtonProps) {
  const ref = useRef<ButtonEl>(null);
  const click = useRef(onClick);
  click.current = onClick;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (secondary) el.setAttribute('variant', 'secondary'); else el.removeAttribute('variant');
    if (type) el.setAttribute('type', type);
    el.toggleAttribute('disabled', !!disabled);
  }, [secondary, type, disabled]);
  useEffect(() => {
    const el = ref.current!;
    const on = () => { if (!el.hasAttribute('disabled')) click.current?.(); };
    el.addEventListener('click', on);
    return () => el.removeEventListener('click', on);
  }, []);
  return <sakuga-button ref={ref}>{children}</sakuga-button>;
}

type ProgressEl = HTMLElement & { set: (v: number, instant?: boolean) => void; reset: () => void };

/** The storm-cloud progress bar. `value` 0..1; undefined hides it. */
export function SkProgress({ value, label, doneLabel }: { value?: number; label: string; doneLabel: string }) {
  const ref = useRef<ProgressEl>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.setAttribute('label', label);
    el.setAttribute('done-label', doneLabel);
  }, [label, doneLabel]);
  useEffect(() => {
    const el = ref.current;
    if (!el || value === undefined) return;
    if (value === 0) el.reset?.();
    else el.set?.(value);
  }, [value]);
  return <sakuga-progress ref={ref} />;
}

export interface ToastHandle { show: (msg: string) => void }
type ToastEl = HTMLElement & { show: (msg?: string) => void };

/** One toast slot, bottom-left: badge unlocks and other news. */
export const SkToast = forwardRef<ToastHandle>(function SkToast(_, handle) {
  const ref = useRef<ToastEl>(null);
  useImperativeHandle(handle, () => ({ show: (msg) => ref.current?.show?.(msg) }), []);
  useEffect(() => { ref.current?.setAttribute('duration', '3.6'); }, []);
  return <sakuga-toast ref={ref} class="sk-toast" />;
});
