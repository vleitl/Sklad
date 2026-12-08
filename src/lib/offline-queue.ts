/**
 * Offline fronta výdejů. Čistá logika bez závislosti na prohlížeči, aby šla testovat.
 *
 * Každý výdej dostane UUID už v telefonu. Server výdej se stejným UUID zapíše jen jednou,
 * takže opakované odeslání (výpadek sítě uprostřed požadavku) nikdy nezdvojí pohyb.
 */
import type { IssueRequest } from "@/lib/issue-types";

export type QueuedIssue = IssueRequest & {
  userId: string;
  label: string;
  queuedAt: string;
  attempts: number;
  status: "pending" | "failed";
  error?: string;
};

export type SendOutcome =
  | { kind: "ok"; duplicate: boolean; belowMin?: boolean }
  | { kind: "rejected"; message: string }
  | { kind: "unauthorized" }
  | { kind: "network" };

export interface QueueStore {
  list(): Promise<QueuedIssue[]>;
  put(item: QueuedIssue): Promise<void>;
  remove(id: string): Promise<void>;
}

export type FlushReport = {
  sent: QueuedIssue[];
  belowMin: QueuedIssue[];
  failed: QueuedIssue[];
  stoppedBy: "network" | "unauthorized" | null;
};

/** Odešle čekající výdeje daného uživatele v pořadí, v jakém vznikly. */
export async function flushQueue(
  store: QueueStore,
  userId: string,
  send: (item: QueuedIssue) => Promise<SendOutcome>,
): Promise<FlushReport> {
  const report: FlushReport = { sent: [], belowMin: [], failed: [], stoppedBy: null };
  const items = (await store.list())
    .filter((i) => i.status === "pending" && i.userId === userId)
    .sort((a, b) => a.queuedAt.localeCompare(b.queuedAt));

  for (const item of items) {
    let outcome: SendOutcome;
    try {
      outcome = await send(item);
    } catch {
      outcome = { kind: "network" };
    }
    if (outcome.kind === "ok") {
      await store.remove(item.id);
      report.sent.push(item);
      if (outcome.belowMin) report.belowMin.push(item);
    } else if (outcome.kind === "rejected") {
      const failed: QueuedIssue = { ...item, status: "failed", attempts: item.attempts + 1, error: outcome.message };
      await store.put(failed);
      report.failed.push(failed);
    } else {
      if (outcome.kind === "network") await store.put({ ...item, attempts: item.attempts + 1 });
      report.stoppedBy = outcome.kind;
      break;
    }
  }
  return report;
}

/** Odeslání výdeje na server a převod odpovědi na výsledek pro frontu. */
export async function sendIssue(item: QueuedIssue, fetchImpl: typeof fetch = fetch): Promise<SendOutcome> {
  const body: IssueRequest = {
    id: item.id,
    partId: item.partId,
    locationId: item.locationId,
    machineId: item.machineId,
    qty: item.qty,
    note: item.note,
    clientTime: item.clientTime,
  };
  let response: Response;
  try {
    response = await fetchImpl("/api/vydej", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    return { kind: "network" };
  }
  if (response.ok) {
    const data = (await response.json()) as { duplicate: boolean; belowMin?: boolean };
    return { kind: "ok", duplicate: data.duplicate, belowMin: data.belowMin };
  }
  if (response.status === 401) return { kind: "unauthorized" };
  if (response.status >= 400 && response.status < 500) {
    const data = (await response.json().catch(() => ({}))) as { error?: string };
    return { kind: "rejected", message: data.error ?? "Server výdej odmítl." };
  }
  return { kind: "network" };
}

/** UUID i mimo zabezpečený kontext (http na místní síti), kde crypto.randomUUID chybí. */
export function newId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
