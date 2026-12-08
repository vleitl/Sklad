import { ActionForm } from "@/components/ActionForm";
import type { UserRole } from "@/db/types";
import { requireUser } from "@/lib/auth";
import { asUser } from "@/lib/db";
import { dateTime } from "@/lib/format";
import { ROLE_LABELS } from "@/lib/roles";
import { createUser, resetSecret, updateUser } from "../actions";

export const metadata = { title: "Uživatelé – Sklad dílů" };

function RoleSelect({ id, defaultValue }: { id: string; defaultValue?: UserRole }) {
  return (
    <select id={id} name="role" defaultValue={defaultValue ?? "skladnik"}>
      {(Object.keys(ROLE_LABELS) as UserRole[]).map((r) => (
        <option key={r} value={r}>
          {ROLE_LABELS[r]}
        </option>
      ))}
    </select>
  );
}

export default async function UsersPage() {
  const session = await requireUser(["admin"]);
  const users = await asUser(session.uid, (tx) =>
    tx
      .selectFrom("users")
      .select(["id", "login", "full_name", "role", "active", "locked_until"])
      .orderBy("active", "desc")
      .orderBy("login")
      .execute(),
  );
  const now = new Date();

  return (
    <main>
      <h1>Uživatelé</h1>
      <section className="card">
        <h2 style={{ marginTop: 0 }}>Nový uživatel</h2>
        <ActionForm action={createUser} submitLabel="Založit" resetOnSuccess>
          <div className="field">
            <label htmlFor="login">Přihlašovací jméno</label>
            <input id="login" name="login" required autoCapitalize="none" />
          </div>
          <div className="field">
            <label htmlFor="fullName">Jméno a příjmení</label>
            <input id="fullName" name="fullName" required />
          </div>
          <div className="field">
            <label htmlFor="role">Role</label>
            <RoleSelect id="role" />
          </div>
          <div className="field">
            <label htmlFor="secret">PIN (4–8 číslic) / heslo admina (10+ znaků)</label>
            <input id="secret" name="secret" type="password" required autoComplete="new-password" />
          </div>
        </ActionForm>
      </section>

      {users.map((u) => {
        const locked = u.locked_until && u.locked_until > now;
        return (
          <section key={u.id} className="card">
            <p style={{ marginTop: 0 }}>
              <strong>{u.login}</strong> {!u.active && <span className="badge">neaktivní</span>}{" "}
              {locked && <span className="badge danger">zablokován do {dateTime(u.locked_until!)}</span>}
            </p>
            <ActionForm action={updateUser} submitLabel="Uložit">
              <input type="hidden" name="id" value={u.id} />
              <div className="field">
                <label htmlFor={`name-${u.id}`}>Jméno</label>
                <input id={`name-${u.id}`} name="fullName" defaultValue={u.full_name} required />
              </div>
              <div className="field">
                <label htmlFor={`role-${u.id}`}>Role</label>
                <RoleSelect id={`role-${u.id}`} defaultValue={u.role} />
              </div>
              <label className="row" style={{ alignItems: "center" }}>
                <input type="checkbox" name="active" defaultChecked={u.active} /> Aktivní
              </label>
            </ActionForm>
            <ActionForm action={resetSecret} submitLabel="Změnit PIN a odblokovat" resetOnSuccess>
              <input type="hidden" name="id" value={u.id} />
              <div className="field">
                <label htmlFor={`secret-${u.id}`}>Nový PIN / heslo</label>
                <input id={`secret-${u.id}`} name="secret" type="password" required autoComplete="new-password" />
              </div>
            </ActionForm>
          </section>
        );
      })}
    </main>
  );
}
