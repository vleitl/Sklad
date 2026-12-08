"use client";

import { useActionState, useEffect, useRef } from "react";
import type { ActionState } from "@/lib/action-state";

type Props = {
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  submitLabel: string;
  children: React.ReactNode;
  className?: string;
  /** Po úspěchu vyprázdnit formulář (u přidávání ano, u úprav ne). */
  resetOnSuccess?: boolean;
  confirm?: string;
  danger?: boolean;
};

/** Formulář pro serverovou akci se zobrazením výsledku. */
export function ActionForm({ action, submitLabel, children, className, resetOnSuccess, confirm, danger }: Props) {
  const [state, formAction, pending] = useActionState(action, null);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state?.ok && resetOnSuccess) formRef.current?.reset();
  }, [state, resetOnSuccess]);

  return (
    <form
      ref={formRef}
      action={formAction}
      className={className ?? "row"}
      onSubmit={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault();
      }}
    >
      {children}
      <button type="submit" className={danger ? "danger" : "primary"} disabled={pending}>
        {pending ? "Ukládám…" : submitLabel}
      </button>
      {state && (
        <p className={`msg ${state.ok ? "ok" : "error"}`} role={state.ok ? "status" : "alert"} style={{ flexBasis: "100%", margin: 0 }}>
          {state.message}
        </p>
      )}
    </form>
  );
}
