import { ActionForm } from "@/components/ActionForm";
import { getLocations } from "@/lib/admin-data";
import { requireUser } from "@/lib/auth";
import { createLocation, updateLocation } from "../actions";

export const metadata = { title: "Lokace – Sklad dílů" };

export default async function LocationsPage() {
  const session = await requireUser(["admin"]);
  const locations = await getLocations(session.uid);
  return (
    <main>
      <h1>Lokace skladu</h1>
      <section className="card">
        <h2 style={{ marginTop: 0 }}>Nová lokace</h2>
        <ActionForm action={createLocation} submitLabel="Přidat lokaci" resetOnSuccess>
          <div className="field">
            <label htmlFor="code">Kód (např. A, B-2)</label>
            <input id="code" name="code" required maxLength={20} />
          </div>
          <div className="field" style={{ flexGrow: 3 }}>
            <label htmlFor="name">Název</label>
            <input id="name" name="name" required />
          </div>
        </ActionForm>
      </section>
      {locations.map((l) => (
        <ActionForm key={l.id} action={updateLocation} submitLabel="Uložit" className="card row">
          <input type="hidden" name="id" value={l.id} />
          <strong style={{ alignSelf: "center", minWidth: "3rem" }}>{l.code}</strong>
          <div className="field" style={{ flexGrow: 3 }}>
            <input name="name" defaultValue={l.name} required aria-label={`Název ${l.code}`} />
          </div>
          <label className="row" style={{ alignItems: "center" }}>
            <input type="checkbox" name="active" defaultChecked={l.active} /> Aktivní
          </label>
        </ActionForm>
      ))}
    </main>
  );
}
