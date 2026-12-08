const czkFormat = new Intl.NumberFormat("cs-CZ", { style: "currency", currency: "CZK", maximumFractionDigits: 0 });
const czkExact = new Intl.NumberFormat("cs-CZ", { style: "currency", currency: "CZK", minimumFractionDigits: 2 });
const numFormat = new Intl.NumberFormat("cs-CZ", { maximumFractionDigits: 3 });

export const czk = (value: number | null | undefined) => (value == null ? "–" : czkFormat.format(value));
export const czkPrecise = (value: number | null | undefined) => (value == null ? "–" : czkExact.format(value));
export const num = (value: number) => numFormat.format(value);
export const qty = (value: number, unit: string) => `${numFormat.format(value)} ${unit}`;

export const dateTime = (value: Date) =>
  value.toLocaleString("cs-CZ", { timeZone: "Europe/Prague", dateStyle: "short", timeStyle: "short" });

const MONTHS = ["led", "úno", "bře", "dub", "kvě", "čvn", "čvc", "srp", "zář", "říj", "lis", "pro"];
/** "2026-07" → "čvc 26" */
export const monthShort = (key: string) => {
  const [y, m] = key.split("-");
  return `${MONTHS[Number(m) - 1]} ${y.slice(2)}`;
};

export const MOVEMENT_LABELS: Record<string, string> = {
  vydej: "Výdej",
  prijem: "Příjem",
  storno: "Storno",
  inventura: "Inventura",
};
