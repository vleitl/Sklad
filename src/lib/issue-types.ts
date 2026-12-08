/** Typy sdílené mezi telefonem (klient) a serverem pro výdej. */
import { z } from "zod";

export const issueRequestSchema = z.object({
  id: z.uuid(),
  partId: z.uuid(),
  locationId: z.uuid(),
  machineId: z.uuid().nullable(),
  qty: z.number().positive().max(100000),
  note: z.string().trim().max(500).nullable(),
  clientTime: z.iso.datetime({ offset: true }),
});
export type IssueRequest = z.infer<typeof issueRequestSchema>;

export const reverseRequestSchema = z.object({
  id: z.uuid(),
  originalId: z.uuid(),
});
export type ReverseRequest = z.infer<typeof reverseRequestSchema>;

export type IssueResponse = { duplicate: boolean; qty?: number; belowMin?: boolean };

export type CatalogPart = {
  id: string;
  code: string;
  name: string;
  unit: string;
  barcodes: string[];
  stock: { locationId: string; qty: number }[];
};

export type Catalog = {
  fetchedAt: string;
  parts: CatalogPart[];
  locations: { id: string; code: string; name: string }[];
  machines: { id: string; code: string; name: string }[];
};

export type RecentIssue = {
  id: string;
  serverTime: string;
  partCode: string;
  partName: string;
  unit: string;
  qty: number;
  machineCode: string | null;
  locationCode: string;
  reversed: boolean;
  reversible: boolean;
};

/** Najde díl podle hlavního nebo alternativního kódu (bez ohledu na velikost písmen a mezery). */
export function findPart(catalog: Catalog, rawCode: string): CatalogPart | null {
  const code = rawCode.trim().toUpperCase();
  if (!code) return null;
  return (
    catalog.parts.find((p) => p.code.toUpperCase() === code) ??
    catalog.parts.find((p) => p.barcodes.some((b) => b.toUpperCase() === code)) ??
    null
  );
}
