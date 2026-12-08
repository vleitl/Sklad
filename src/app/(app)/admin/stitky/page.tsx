import { getParts } from "@/lib/admin-data";
import { requireUser } from "@/lib/auth";
import { Labels } from "./Labels";

export const metadata = { title: "Štítky – Sklad dílů" };

export default async function LabelsPage() {
  const session = await requireUser(["admin"]);
  const parts = (await getParts(session.uid)).filter((p) => p.active);
  return (
    <main>
      <h1 className="no-print">Tisk štítků</h1>
      <p className="no-print muted">
        Štítky s čárovým kódem (Code 128) pro díly bez vlastního kódu. Vyberte díly a vytiskněte na arch nebo
        tiskárnu štítků.
      </p>
      <Labels parts={parts.map((p) => ({ code: p.code, name: p.name }))} />
    </main>
  );
}
