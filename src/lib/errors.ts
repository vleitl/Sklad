/** Převod chyb z databáze (RAISE 'SKLAD:kod') na srozumitelné české hlášky. */

const MESSAGES: Record<string, string> = {
  neprihlasen: "Nejste přihlášen.",
  nedostatecna_opravneni: "K této akci nemáte oprávnění.",
  ucet_zablokovan: "Účet je po opakovaném chybném zadání dočasně zablokován. Zkuste to za 15 minut nebo kontaktujte administrátora.",
  neplatny_pin: "PIN musí mít 4–8 číslic (administrátor může místo PINu použít heslo s alespoň 10 znaky).",
  nenalezeno: "Záznam nebyl nalezen.",
  neplatne_mnozstvi: "Zadejte kladné množství.",
  neplatny_dil: "Díl neexistuje nebo je vyřazený.",
  neplatna_lokace: "Lokace neexistuje nebo je vyřazená.",
  neplatny_stroj: "Stroj neexistuje nebo je vyřazený.",
  chybi_stroj: "Vyberte stroj, nebo u výdeje bez stroje vyplňte poznámku.",
  storno_nelze_stornovat: "Storno nelze stornovat.",
  jiz_stornovano: "Tento pohyb už byl stornován.",
  storno_nepovoleno: "Skladník může stornovat jen vlastní výdej do 15 minut. Jinak kontaktujte administrátora.",
  pohyby_nelze_menit: "Pohyby nelze měnit ani mazat. Opravu proveďte stornem.",
};

export class AppError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "AppError";
  }
}

/** Kód chyby z databáze, nebo null, pokud nejde o naši chybu. */
export function dbErrorCode(err: unknown): string | null {
  if (err instanceof AppError) return err.code;
  if (err && typeof err === "object" && "message" in err && typeof err.message === "string") {
    const match = /SKLAD:([a-z_]+)/.exec(err.message);
    if (match) return match[1];
    if ("code" in err && err.code === "23505") return "duplicita";
    if ("code" in err && err.code === "42501") return "nedostatecna_opravneni";
  }
  return null;
}

/** Hláška pro uživatele. Neznámé chyby nevyzrazují detaily. */
export function userMessage(err: unknown): string {
  if (err instanceof AppError) return err.message;
  const code = dbErrorCode(err);
  if (code === "duplicita") return "Záznam se stejným kódem už existuje.";
  if (code && MESSAGES[code]) return MESSAGES[code];
  return "Nastala neočekávaná chyba. Zkuste to znovu.";
}
