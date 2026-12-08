import { NextResponse } from "next/server";
import { apiUser } from "@/lib/auth";
import { errorResponse, unauthorized } from "@/lib/api";
import { toCsv } from "@/lib/csv";
import { MOVEMENT_LABELS } from "@/lib/format";
import { suggestedOrder } from "@/lib/order";
import { getMovements, getStock, parseFilters } from "@/lib/reports";

/** Exporty do CSV: pohyby, spotřeba (jen výdeje a storna), stav skladu, podklad pro objednávku. */
export async function GET(request: Request) {
  const session = await apiUser(["admin", "nakup", "zakaznik"]);
  if (!session) return unauthorized();

  const url = new URL(request.url);
  const kind = url.searchParams.get("typ") ?? "pohyby";
  const filters = parseFilters(Object.fromEntries(url.searchParams));

  try {
    let csv: string;
    let name: string;
    if (kind === "pohyby" || kind === "spotreba") {
      const type = kind === "pohyby" ? url.searchParams.get("typ_pohybu") : null;
      let rows = await getMovements(session.uid, filters, { type });
      if (kind === "spotreba") rows = rows.filter((r) => r.cost != null);
      csv = toCsv(
        ["Čas", "Typ", "Kód dílu", "Díl", "Jednotka", "Lokace", "Stroj", "Název stroje", "Kdo", "Změna množství", "Cena/j. (Kč)", "Náklad (Kč)", "Poznámka", "ID pohybu", "Storno pohybu"],
        rows.map((r) => [
          r.serverTime, MOVEMENT_LABELS[r.type] ?? r.type, r.partCode, r.partName, r.unit, r.locationCode,
          r.machineCode, r.machineName, r.userName, r.qtyChange, r.unitPrice, r.cost, r.note, r.id, r.reversesId,
        ]),
      );
      name = `${kind}_${filters.from}_${filters.to}.csv`;
    } else if (kind === "stav" || kind === "objednavka") {
      if (kind === "objednavka" && session.role === "zakaznik") return unauthorized();
      const rows = await getStock(session.uid, kind === "objednavka");
      csv =
        kind === "stav"
          ? toCsv(
              ["Kód dílu", "Díl", "Lokace", "Stav", "Jednotka", "Minimum", "Cena/j. (Kč)", "Pod minimem"],
              rows.map((r) => [r.code, r.name, r.locationCode, r.qty, r.unit, r.minQty, r.price, r.alertSince ? "ano" : "ne"]),
            )
          : toCsv(
              ["Kód dílu", "Díl", "Lokace", "Stav", "Minimum", "Navrženo objednat", "Jednotka", "Cena/j. (Kč)"],
              rows.map((r) => [r.code, r.name, r.locationCode, r.qty, r.minQty, suggestedOrder(r.qty, r.minQty), r.unit, r.price]),
            );
      name = `${kind}_${new Date().toISOString().slice(0, 10)}.csv`;
    } else {
      return NextResponse.json({ error: "Neznámý typ exportu." }, { status: 400 });
    }
    return new NextResponse(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${name}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return errorResponse(err);
  }
}
