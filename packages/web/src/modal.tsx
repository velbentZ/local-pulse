import { useId, useLayoutEffect, useRef } from 'react';
import type { ReactNode } from 'react';

export function Modal({ title, onDismiss, children, busy = false }: {
  title: string; onDismiss: () => void; children: ReactNode; busy?: boolean;
}) {
  const id = useId();
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => { if (dialog.open) dialog.close(); };
  }, []);
  return <dialog ref={ref} aria-labelledby={id} onCancel={event => {
    event.preventDefault();
    if (!busy) onDismiss();
  }}>
    <h2 id={id}>{title}</h2>
    {children}
  </dialog>;
}
