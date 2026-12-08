"use client";

import { useActionState } from "react";
import { login, type LoginState } from "./actions";

const initial: LoginState = { error: null, login: "" };

export function LoginForm() {
  const [state, action, pending] = useActionState(login, initial);
  return (
    <form action={action} className="card stack">
      {state.error && (
        <p className="msg error" role="alert">
          {state.error}
        </p>
      )}
      <div>
        <label htmlFor="login">Přihlašovací jméno</label>
        <input id="login" name="login" autoComplete="username" autoCapitalize="none" defaultValue={state.login} required />
      </div>
      <div>
        <label htmlFor="secret">PIN (administrátor: heslo)</label>
        <input id="secret" name="secret" type="password" autoComplete="current-password" required />
      </div>
      <button type="submit" className="primary big" disabled={pending}>
        {pending ? "Přihlašuji…" : "Přihlásit"}
      </button>
    </form>
  );
}
