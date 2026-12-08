"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { idbQueueStore, loadCatalog, saveCatalog } from "@/lib/browser-storage";
import { findPart, type Catalog, type CatalogPart, type RecentIssue } from "@/lib/issue-types";
import { newId, type FlushReport, type QueuedIssue } from "@/lib/offline-queue";
import { Scanner } from "./Scanner";
import { useIssueQueue } from "./useIssueQueue";

const NO_MACHINE = "__bez_stroje__";

type Draft = {
  step: "scan" | "details";
  code: string;
  partId: string | null;
  locationId: string | null;
  machineId: string;
  qty: string;
  note: string;
};

const emptyDraft = (machineId = ""): Draft => ({
  step: "scan",
  code: "",
  partId: null,
  locationId: null,
  machineId,
  qty: "1",
  note: "",
});

type Message = { kind: "ok" | "warn" | "error"; text: string } | null;

function fmtQty(qty: number, unit: string) {
  return `${qty.toLocaleString("cs-CZ")} ${unit}`;
}

/** Rozpracovaný výdej v Local Storage: přežije otočení displeje i obnovení stránky. */
function useDraft(userId: string) {
  const key = `sklad:vydej:koncept:${userId}`;
  const lastMachineKey = `sklad:vydej:posledni-stroj:${userId}`;
  const [draft, setDraftState] = useState<Draft>(emptyDraft());
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(key);
      const lastMachine = localStorage.getItem(lastMachineKey) ?? "";
      // Načtení uloženého konceptu po hydrataci je záměrné (localStorage na serveru neexistuje).
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setDraftState(saved ? { ...emptyDraft(lastMachine), ...(JSON.parse(saved) as Partial<Draft>) } : emptyDraft(lastMachine));
    } catch {
      setDraftState(emptyDraft());
    }
    setLoaded(true);
  }, [key, lastMachineKey]);

  const setDraft = useCallback(
    (update: Partial<Draft>) => {
      setDraftState((prev) => {
        const next = { ...prev, ...update };
        try {
          localStorage.setItem(key, JSON.stringify(next));
          if (next.machineId) localStorage.setItem(lastMachineKey, next.machineId);
        } catch {
          // Plné úložiště nevadí, koncept jen nepřežije obnovení stránky.
        }
        return next;
      });
    },
    [key, lastMachineKey],
  );

  const reset = useCallback(() => {
    setDraftState((prev) => {
      const next = emptyDraft(prev.machineId);
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {
        // ignorovat
      }
      return next;
    });
  }, [key]);

  return { draft, setDraft, reset, loaded };
}

export function IssueApp({ userId }: { userId: string }) {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [message, setMessage] = useState<Message>(null);
  const [recent, setRecent] = useState<RecentIssue[]>([]);
  const { draft, setDraft, reset, loaded } = useDraft(userId);

  const loadRecent = useCallback(async () => {
    try {
      const res = await fetch("/api/vydej/moje", { cache: "no-store" });
      if (res.ok) setRecent((await res.json()) as RecentIssue[]);
    } catch {
      // offline – seznam zůstane, jak byl
    }
  }, []);

  const refreshCatalog = useCallback(async () => {
    try {
      const res = await fetch("/api/katalog", { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      const fresh = (await res.json()) as Catalog;
      setCatalog(fresh);
      setCatalogError(null);
      await saveCatalog(fresh);
    } catch {
      const cached = await loadCatalog();
      if (cached) {
        setCatalog((current) => current ?? cached);
        setCatalogError(
          `Offline: katalog z ${new Date(cached.fetchedAt).toLocaleString("cs-CZ")}. Stavy nemusí být aktuální.`,
        );
      } else {
        setCatalogError("Katalog dílů se nepodařilo načíst. Připojte se k internetu.");
      }
    }
  }, []);

  const onFlushed = useCallback(
    (report: FlushReport) => {
      if (report.sent.length > 0) {
        void refreshCatalog();
        void loadRecent();
      }
      if (report.belowMin.length > 0) {
        setMessage({
          kind: "warn",
          text: `Stav pod minimem: ${report.belowMin.map((i) => i.label).join(", ")}. Administrátor dostal upozornění.`,
        });
      }
      if (report.failed.length > 0) {
        setMessage({ kind: "error", text: `Server odmítl výdej: ${report.failed[0].error ?? ""}` });
      }
    },
    [loadRecent, refreshCatalog],
  );

  const queue = useIssueQueue(userId, onFlushed);

  useEffect(() => {
    // Načtení katalogu a historie po připojení komponenty.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refreshCatalog();
    void loadRecent();
  }, [loadRecent, refreshCatalog]);

  const part: CatalogPart | null = useMemo(
    () => (catalog && draft.partId ? (catalog.parts.find((p) => p.id === draft.partId) ?? null) : null),
    [catalog, draft.partId],
  );

  const pendingQtyFor = (partId: string, locationId: string) =>
    queue.pending.filter((i) => i.partId === partId && i.locationId === locationId).reduce((s, i) => s + i.qty, 0);

  function lookup(rawCode: string) {
    setMessage(null);
    const code = rawCode.trim();
    if (!code) return;
    if (!catalog) {
      setMessage({ kind: "error", text: "Katalog dílů není načtený." });
      return;
    }
    const found = findPart(catalog, code);
    if (!found) {
      setDraft({ code });
      setMessage({ kind: "error", text: `Díl s kódem „${code}“ nebyl nalezen.` });
      return;
    }
    const withStock = found.stock.filter((s) => s.qty > 0);
    const locationId =
      withStock.length === 1 ? withStock[0].locationId : found.stock.length === 1 ? found.stock[0].locationId : null;
    setDraft({ step: "details", code, partId: found.id, locationId, qty: "1", note: "" });
  }

  async function confirm() {
    if (!part || !catalog) return;
    const qty = Number(draft.qty.replace(",", "."));
    if (!Number.isFinite(qty) || qty <= 0) {
      setMessage({ kind: "error", text: "Zadejte kladné množství." });
      return;
    }
    if (!draft.locationId) {
      setMessage({ kind: "error", text: "Vyberte lokaci, ze které díl berete." });
      return;
    }
    if (!draft.machineId) {
      setMessage({ kind: "error", text: "Vyberte stroj." });
      return;
    }
    const withoutMachine = draft.machineId === NO_MACHINE;
    if (withoutMachine && !draft.note.trim()) {
      setMessage({ kind: "error", text: "U výdeje bez stroje vyplňte poznámku (k čemu díl je)." });
      return;
    }
    const machine = catalog.machines.find((m) => m.id === draft.machineId);
    const item: QueuedIssue = {
      id: newId(),
      partId: part.id,
      locationId: draft.locationId,
      machineId: withoutMachine ? null : draft.machineId,
      qty,
      note: draft.note.trim() || null,
      clientTime: new Date().toISOString(),
      userId,
      label: `${part.code} ${part.name} – ${fmtQty(qty, part.unit)}${machine ? ` → ${machine.code}` : ""}`,
      queuedAt: new Date().toISOString(),
      attempts: 0,
      status: "pending",
    };
    reset();
    setMessage({ kind: "ok", text: `Odesílám: ${item.label}` });
    await queue.enqueue(item);
    const stillQueued = (await idbQueueStore.list()).find((i) => i.id === item.id);
    if (!stillQueued) setMessage({ kind: "ok", text: `Vydáno: ${item.label}` });
    else if (stillQueued.status === "pending")
      setMessage({ kind: "warn", text: `Uloženo v telefonu, odešle se po připojení: ${item.label}` });
  }

  async function reverse(issue: RecentIssue) {
    if (!window.confirm(`Stornovat výdej ${issue.partCode} (${fmtQty(issue.qty, issue.unit)})?`)) return;
    try {
      const res = await fetch("/api/vydej/storno", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: newId(), originalId: issue.id }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "Storno se nepodařilo.");
      setMessage({ kind: "ok", text: `Stornováno: ${issue.partCode} ${issue.partName}` });
      void loadRecent();
      void refreshCatalog();
    } catch (err) {
      setMessage({ kind: "error", text: err instanceof Error ? err.message : "Storno se nepodařilo." });
    }
  }

  if (!loaded) return <p className="muted">Načítám…</p>;

  return (
    <div className="stack">
      <div className="status-line" aria-live="polite">
        <span className={`badge ${queue.online ? "ok" : "warn"}`} data-testid="online-status">
          {queue.online ? "Online" : "Offline"}
        </span>
        {queue.pending.length > 0 && (
          <span className="badge warn" data-testid="pending-count">
            Čeká na odeslání: {queue.pending.length}
          </span>
        )}
        {queue.pending.length > 0 && queue.online && (
          <button type="button" className="small" onClick={() => void queue.flush()}>
            Odeslat nyní
          </button>
        )}
      </div>

      {queue.needsLogin && (
        <p className="msg warn">
          Přihlášení vypršelo. Výdeje zůstávají uložené v telefonu. <a href="/login">Přihlaste se znovu</a> a odešlou se.
        </p>
      )}
      {catalogError && <p className="msg warn">{catalogError}</p>}
      {message && (
        <p className={`msg ${message.kind}`} role={message.kind === "error" ? "alert" : "status"}>
          {message.text}
        </p>
      )}

      {queue.failed.map((item) => (
        <div key={item.id} className="msg error">
          <strong>Neodesláno:</strong> {item.label}
          <br />
          {item.error}
          <div style={{ marginTop: "0.5rem" }}>
            <button type="button" onClick={() => void queue.discard(item.id)}>
              Zahodit
            </button>
          </div>
        </div>
      ))}
      {queue.otherUsers.length > 0 && (
        <p className="msg warn small">
          V telefonu čeká {queue.otherUsers.length} výdej(ů) jiného uživatele. Odešlou se po jeho přihlášení.
        </p>
      )}

      {draft.step === "scan" || !part ? (
        <section className="card stack">
          <Scanner onCode={lookup} />
          <form
            className="row"
            onSubmit={(e) => {
              e.preventDefault();
              lookup(draft.code);
            }}
          >
            <div className="field">
              <label htmlFor="code">Kód dílu (ruční zadání)</label>
              <input
                id="code"
                value={draft.code}
                onChange={(e) => setDraft({ code: e.target.value })}
                autoCapitalize="characters"
                autoComplete="off"
                inputMode="text"
                placeholder="např. D-1001 nebo EAN"
              />
            </div>
            <button type="submit">Vyhledat</button>
          </form>
        </section>
      ) : (
        <section className="card stack" aria-label="Detail výdeje">
          <div>
            <div className="small muted">{part.code}</div>
            <div style={{ fontSize: "1.2rem", fontWeight: 700 }} data-testid="part-name">
              {part.name}
            </div>
          </div>

          <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
            <legend className="small" style={{ fontWeight: 600, marginBottom: "0.25rem" }}>
              Lokace
            </legend>
            <div className="choice-list">
              {catalog?.locations.map((loc) => {
                const qty = (part.stock.find((s) => s.locationId === loc.id)?.qty ?? 0) - pendingQtyFor(part.id, loc.id);
                const known = part.stock.some((s) => s.locationId === loc.id);
                if (!known) return null;
                return (
                  <button
                    key={loc.id}
                    type="button"
                    aria-pressed={draft.locationId === loc.id}
                    onClick={() => setDraft({ locationId: loc.id })}
                  >
                    {loc.code} – {loc.name}{" "}
                    <span className={`badge ${qty <= 0 ? "danger" : ""}`}>{fmtQty(qty, part.unit)}</span>
                  </button>
                );
              })}
              {part.stock.length === 0 && (
                <p className="msg warn small">Díl není evidován v žádné lokaci. Kontaktujte administrátora.</p>
              )}
            </div>
          </fieldset>

          <div>
            <label htmlFor="machine">Stroj</label>
            <select id="machine" value={draft.machineId} onChange={(e) => setDraft({ machineId: e.target.value })}>
              <option value="">– vyberte stroj –</option>
              {catalog?.machines.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.code} – {m.name}
                </option>
              ))}
              <option value={NO_MACHINE}>Bez stroje (vyplňte poznámku)</option>
            </select>
          </div>

          <div>
            <label htmlFor="qty">Množství ({part.unit})</label>
            <div className="row" style={{ flexWrap: "nowrap" }}>
              <button
                type="button"
                aria-label="Méně"
                onClick={() => setDraft({ qty: String(Math.max(1, Number(draft.qty) - 1 || 1)) })}
              >
                −
              </button>
              <input
                id="qty"
                value={draft.qty}
                onChange={(e) => setDraft({ qty: e.target.value })}
                inputMode="decimal"
                style={{ textAlign: "center" }}
              />
              <button type="button" aria-label="Více" onClick={() => setDraft({ qty: String((Number(draft.qty) || 0) + 1) })}>
                +
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="note">Poznámka</label>
            <input id="note" value={draft.note} onChange={(e) => setDraft({ note: e.target.value })} maxLength={500} />
          </div>

          <button type="button" className="primary big" onClick={() => void confirm()}>
            Vydat
          </button>
          <button type="button" onClick={() => reset()}>
            Zrušit
          </button>
        </section>
      )}

      {queue.pending.length > 0 && (
        <section>
          <h2>Čeká na odeslání</h2>
          <ul className="small">
            {queue.pending.map((i) => (
              <li key={i.id}>{i.label}</li>
            ))}
          </ul>
        </section>
      )}

      {recent.length > 0 && (
        <section>
          <h2>Moje poslední výdeje</h2>
          <div className="table-wrap">
            <table>
              <tbody>
                {recent.map((r) => (
                  <tr key={r.id}>
                    <td className="small">
                      {new Date(r.serverTime).toLocaleTimeString("cs-CZ", { hour: "2-digit", minute: "2-digit" })}
                    </td>
                    <td>
                      {r.partCode} {r.partName}
                      <div className="small muted">
                        {fmtQty(r.qty, r.unit)} · {r.locationCode}
                        {r.machineCode ? ` → ${r.machineCode}` : ""}
                      </div>
                    </td>
                    <td className="num">
                      {r.reversed ? (
                        <span className="badge">Stornováno</span>
                      ) : r.reversible ? (
                        <button type="button" className="danger small" onClick={() => void reverse(r)}>
                          Storno
                        </button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
