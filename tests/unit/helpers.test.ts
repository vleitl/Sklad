import { describe, expect, it } from "vitest";
import { toCsv } from "@/lib/csv";
import { findPart, issueRequestSchema, type Catalog } from "@/lib/issue-types";
import { suggestedOrder } from "@/lib/order";
import { canAccess } from "@/lib/roles";

const catalog: Catalog = {
  fetchedAt: "",
  locations: [],
  machines: [],
  parts: [
    { id: "1", code: "D-1001", name: "Ložisko", unit: "ks", barcodes: ["2000000010010"], stock: [] },
    { id: "2", code: "0123456789012", name: "EAN s nulou", unit: "ks", barcodes: [], stock: [] },
  ],
};

describe("findPart", () => {
  it("najde díl podle kódu bez ohledu na velikost písmen a mezery", () => {
    expect(findPart(catalog, "  d-1001 ")?.id).toBe("1");
  });
  it("najde díl podle alternativního čárového kódu", () => {
    expect(findPart(catalog, "2000000010010")?.id).toBe("1");
  });
  it("zachová úvodní nulu EAN (kód je text, ne číslo)", () => {
    expect(findPart(catalog, "0123456789012")?.id).toBe("2");
    expect(findPart(catalog, "123456789012")).toBeNull();
  });
});

describe("issueRequestSchema", () => {
  it("odmítne nečíselné nebo záporné množství a chybějící UUID", () => {
    const valid = {
      id: "6f1c2b8e-3a4d-4e5f-8a9b-0c1d2e3f4a5b",
      partId: "6f1c2b8e-3a4d-4e5f-8a9b-0c1d2e3f4a5c",
      locationId: "6f1c2b8e-3a4d-4e5f-8a9b-0c1d2e3f4a5d",
      machineId: null,
      qty: 2,
      note: "x",
      clientTime: "2026-12-08T10:00:00.000Z",
    };
    expect(issueRequestSchema.safeParse(valid).success).toBe(true);
    expect(issueRequestSchema.safeParse({ ...valid, qty: "2" }).success).toBe(false);
    expect(issueRequestSchema.safeParse({ ...valid, qty: -1 }).success).toBe(false);
    expect(issueRequestSchema.safeParse({ ...valid, id: "abc" }).success).toBe(false);
  });
});

describe("toCsv", () => {
  it("používá středník, desetinnou čárku a BOM", () => {
    expect(toCsv(["a", "b"], [[1.5, "x"]])).toBe("﻿a;b\r\n1,5;x\r\n");
  });
  it("uzavře do uvozovek text se středníkem a ochrání před vzorci", () => {
    expect(toCsv(["a"], [["x;y"], ["=SUM(A1)"]])).toBe('﻿a\r\n"x;y"\r\n\'=SUM(A1)\r\n');
  });
});

describe("suggestedOrder", () => {
  it("doplní stav na dvojnásobek minima, alespoň 1", () => {
    expect(suggestedOrder(1, 5)).toBe(9);
    expect(suggestedOrder(-2, 3)).toBe(8);
    expect(suggestedOrder(10, 0)).toBe(1);
  });
});

describe("canAccess", () => {
  it("odpovídá rolím ze zadání", () => {
    expect(canAccess("skladnik", "/vydej")).toBe(true);
    expect(canAccess("skladnik", "/prehled")).toBe(false);
    expect(canAccess("zakaznik", "/prehled")).toBe(true);
    expect(canAccess("zakaznik", "/admin/dily")).toBe(false);
    expect(canAccess("zakaznik", "/api/vydej")).toBe(false);
    expect(canAccess("nakup", "/upozorneni")).toBe(true);
    expect(canAccess("admin", "/admin/uzivatele")).toBe(true);
  });
});
