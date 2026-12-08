import { describe, expect, it, vi } from "vitest";
import { flushQueue, newId, sendIssue, type QueuedIssue, type QueueStore, type SendOutcome } from "@/lib/offline-queue";

function memoryStore(initial: QueuedIssue[] = []): QueueStore & { items: Map<string, QueuedIssue> } {
  const items = new Map(initial.map((i) => [i.id, i]));
  return {
    items,
    list: async () => [...items.values()],
    put: async (item) => void items.set(item.id, item),
    remove: async (id) => void items.delete(id),
  };
}

let seq = 0;
function item(overrides: Partial<QueuedIssue> = {}): QueuedIssue {
  seq += 1;
  return {
    id: newId(),
    partId: newId(),
    locationId: newId(),
    machineId: newId(),
    qty: 1,
    note: null,
    clientTime: new Date().toISOString(),
    userId: "u1",
    label: `položka ${seq}`,
    queuedAt: new Date(Date.UTC(2026, 0, 1, 0, 0, seq)).toISOString(),
    attempts: 0,
    status: "pending",
    ...overrides,
  };
}

describe("flushQueue", () => {
  it("odešle čekající položky v pořadí vzniku a odebere je z fronty", async () => {
    const a = item();
    const b = item();
    const store = memoryStore([b, a]);
    const sent: string[] = [];
    const report = await flushQueue(store, "u1", async (i) => {
      sent.push(i.id);
      return { kind: "ok", duplicate: false };
    });
    expect(sent).toEqual([a.id, b.id]);
    expect(report.sent).toHaveLength(2);
    expect(store.items.size).toBe(0);
  });

  it("při výpadku sítě skončí a položky ponechá (včetně neodeslaných)", async () => {
    const a = item();
    const b = item();
    const store = memoryStore([a, b]);
    const send = vi.fn(async (): Promise<SendOutcome> => ({ kind: "network" }));
    const report = await flushQueue(store, "u1", send);
    expect(send).toHaveBeenCalledTimes(1);
    expect(report.stoppedBy).toBe("network");
    expect(store.items.size).toBe(2);
    expect(store.items.get(a.id)?.attempts).toBe(1);
  });

  it("výjimka při odesílání se chová jako výpadek sítě", async () => {
    const store = memoryStore([item()]);
    const report = await flushQueue(store, "u1", async () => {
      throw new Error("offline");
    });
    expect(report.stoppedBy).toBe("network");
    expect(store.items.size).toBe(1);
  });

  it("odmítnutou položku označí jako chybnou a pokračuje dalšími", async () => {
    const bad = item();
    const good = item();
    const store = memoryStore([bad, good]);
    const report = await flushQueue(store, "u1", async (i) =>
      i.id === bad.id ? { kind: "rejected", message: "Stroj je vyřazený." } : { kind: "ok", duplicate: false },
    );
    expect(report.failed).toHaveLength(1);
    expect(store.items.get(bad.id)?.status).toBe("failed");
    expect(store.items.get(bad.id)?.error).toBe("Stroj je vyřazený.");
    expect(store.items.has(good.id)).toBe(false);
  });

  it("po vypršení přihlášení skončí a nic neztratí", async () => {
    const store = memoryStore([item(), item()]);
    const report = await flushQueue(store, "u1", async () => ({ kind: "unauthorized" }));
    expect(report.stoppedBy).toBe("unauthorized");
    expect(store.items.size).toBe(2);
  });

  it("neposílá výdeje jiného uživatele ani již chybné položky", async () => {
    const other = item({ userId: "u2" });
    const failed = item({ status: "failed" });
    const store = memoryStore([other, failed]);
    const send = vi.fn(async (): Promise<SendOutcome> => ({ kind: "ok", duplicate: false }));
    await flushQueue(store, "u1", send);
    expect(send).not.toHaveBeenCalled();
    expect(store.items.size).toBe(2);
  });

  it("hlásí výdeje, po kterých stav klesl pod minimum", async () => {
    const store = memoryStore([item()]);
    const report = await flushQueue(store, "u1", async () => ({ kind: "ok", duplicate: false, belowMin: true }));
    expect(report.belowMin).toHaveLength(1);
  });

  it("duplicitu ze serveru (už zapsáno dříve) bere jako úspěch", async () => {
    const store = memoryStore([item()]);
    const report = await flushQueue(store, "u1", async () => ({ kind: "ok", duplicate: true }));
    expect(report.sent).toHaveLength(1);
    expect(store.items.size).toBe(0);
  });
});

describe("sendIssue", () => {
  const respond = (status: number, body: unknown) =>
    (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

  it("převádí odpovědi serveru na výsledky fronty", async () => {
    expect(await sendIssue(item(), respond(200, { duplicate: false, belowMin: true }))).toEqual({
      kind: "ok",
      duplicate: false,
      belowMin: true,
    });
    expect(await sendIssue(item(), respond(401, {}))).toEqual({ kind: "unauthorized" });
    expect(await sendIssue(item(), respond(422, { error: "Neplatný stroj" }))).toEqual({ kind: "rejected", message: "Neplatný stroj" });
    expect(await sendIssue(item(), respond(500, {}))).toEqual({ kind: "network" });
    const failing = (async () => {
      throw new TypeError("Failed to fetch");
    }) as unknown as typeof fetch;
    expect(await sendIssue(item(), failing)).toEqual({ kind: "network" });
  });

  it("neposílá serveru interní údaje fronty", async () => {
    let body: Record<string, unknown> = {};
    const capture = (async (_url: string, init: RequestInit) => {
      body = JSON.parse(String(init.body));
      return new Response(JSON.stringify({ duplicate: false }), { status: 200 });
    }) as unknown as typeof fetch;
    await sendIssue(item(), capture);
    expect(Object.keys(body).sort()).toEqual(["clientTime", "id", "locationId", "machineId", "note", "partId", "qty"]);
  });
});

describe("newId", () => {
  it("vytváří platná unikátní UUID v4", () => {
    const set = new Set(Array.from({ length: 1000 }, () => newId()));
    expect(set.size).toBe(1000);
    for (const id of set) expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});
