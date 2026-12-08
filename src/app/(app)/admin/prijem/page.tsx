import { ActionForm } from "@/components/ActionForm";
import { getLocations, getParts } from "@/lib/admin-data";
import { requireUser } from "@/lib/auth";
import { receive } from "../actions";

export const metadata = { title: "Příjem – Sklad dílů" };

export default async function ReceivePage() {
  const session = await requireUser(["admin"]);
  const [parts, locations] = await Promise.all([getParts(session.uid), getLocations(session.uid)]);
  return (
    <main>
      <h1>Příjem zboží</h1>
      <ActionForm action={receive} submitLabel="Naskladnit" resetOnSuccess className="card row">
        <div className="field">
          <label htmlFor="code">Kód dílu</label>
          <input id="code" name="code" list="parts-list" required autoComplete="off" />
          <datalist id="parts-list">
            {parts
              .filter((p) => p.active)
              .map((p) => (
                <option key={p.id} value={p.code}>
                  {p.name}
                </option>
              ))}
          </datalist>
        </div>
        <div className="field">
          <label htmlFor="locationId">Lokace</label>
          <select id="locationId" name="locationId" required>
            {locations
              .filter((l) => l.active)
              .map((l) => (
                <option key={l.id} value={l.id}>
                  {l.code} – {l.name}
                </option>
              ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="qty">Množství</label>
          <input id="qty" name="qty" inputMode="decimal" required />
        </div>
        <div className="field">
          <label htmlFor="note">Poznámka (např. číslo dodacího listu)</label>
          <input id="note" name="note" />
        </div>
      </ActionForm>
      <p className="small muted">Nový díl nejdřív založte v sekci Díly.</p>
    </main>
  );
}
