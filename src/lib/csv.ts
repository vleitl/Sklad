/** CSV pro český Excel: středník jako oddělovač, desetinná čárka, BOM kvůli diakritice. */
export type CsvValue = string | number | null | undefined | Date;

function cell(value: CsvValue): string {
  if (value == null) return "";
  let text: string;
  if (value instanceof Date) {
    text = value.toLocaleString("cs-CZ", { timeZone: "Europe/Prague" });
  } else if (typeof value === "number") {
    text = String(value).replace(".", ",");
  } else {
    text = value;
  }
  // Ochrana proti vzorcům v Excelu (CSV injection).
  if (/^[=+\-@\t\r]/.test(text) && typeof value === "string") text = `'${text}`;
  return /[";\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(header: string[], rows: CsvValue[][]): string {
  return "﻿" + [header, ...rows].map((r) => r.map(cell).join(";")).join("\r\n") + "\r\n";
}
