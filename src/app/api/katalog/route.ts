import { NextResponse } from "next/server";
import { apiUser } from "@/lib/auth";
import { asUser } from "@/lib/db";
import { errorResponse, unauthorized } from "@/lib/api";
import type { Catalog } from "@/lib/issue-types";

/** Katalog pro telefon: díly, kódy, stavy, lokace a stroje. Telefon si ho uloží pro offline režim. */
export async function GET() {
  const session = await apiUser(["skladnik", "admin"]);
  if (!session) return unauthorized();
  try {
    const catalog = await asUser(session.uid, async (tx): Promise<Catalog> => {
      const [parts, barcodes, stock, locations, machines] = await Promise.all([
        tx.selectFrom("parts").select(["id", "code", "name", "unit"]).where("active", "=", true).orderBy("code").execute(),
        tx.selectFrom("part_barcodes").select(["barcode", "part_id"]).execute(),
        tx.selectFrom("stock").select(["part_id", "location_id", "qty"]).execute(),
        tx.selectFrom("locations").select(["id", "code", "name"]).where("active", "=", true).orderBy("code").execute(),
        tx.selectFrom("machines").select(["id", "code", "name"]).where("active", "=", true).orderBy("code").execute(),
      ]);
      return {
        fetchedAt: new Date().toISOString(),
        parts: parts.map((p) => ({
          ...p,
          barcodes: barcodes.filter((b) => b.part_id === p.id).map((b) => b.barcode),
          stock: stock.filter((s) => s.part_id === p.id).map((s) => ({ locationId: s.location_id, qty: s.qty })),
        })),
        locations,
        machines,
      };
    });
    return NextResponse.json(catalog, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return errorResponse(err);
  }
}
