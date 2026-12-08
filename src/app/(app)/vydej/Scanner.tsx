"use client";

import { useEffect, useRef, useState } from "react";

type Props = {
  onCode: (code: string) => void;
};

/**
 * Čtečka čárových a QR kódů přes kameru telefonu (knihovna html5-qrcode).
 * Když kamera není povolená nebo dostupná, jen to oznámí; ruční zadání funguje vždy.
 */
export function Scanner({ onCode }: Props) {
  const [active, setActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const onCodeRef = useRef(onCode);
  const regionId = "scanner-region";

  useEffect(() => {
    onCodeRef.current = onCode;
  }, [onCode]);

  useEffect(() => {
    if (!active) return;
    let stopped = false;
    let scanner: import("html5-qrcode").Html5Qrcode | null = null;

    (async () => {
      try {
        const { Html5Qrcode, Html5QrcodeSupportedFormats: F } = await import("html5-qrcode");
        if (stopped) return;
        scanner = new Html5Qrcode(regionId, {
          verbose: false,
          formatsToSupport: [F.EAN_13, F.EAN_8, F.CODE_128, F.CODE_39, F.UPC_A, F.QR_CODE, F.DATA_MATRIX],
        });
        await scanner.start(
          { facingMode: "environment" },
          { fps: 10, qrbox: { width: 260, height: 140 } },
          (decoded) => {
            if (stopped) return;
            stopped = true;
            navigator.vibrate?.(80);
            scanner
              ?.stop()
              .catch(() => undefined)
              .finally(() => {
                setActive(false);
                onCodeRef.current(decoded);
              });
          },
          () => undefined,
        );
      } catch {
        setError("Kameru se nepodařilo spustit. Povolte ji v prohlížeči, nebo zadejte kód ručně.");
        setActive(false);
      }
    })();

    return () => {
      stopped = true;
      if (scanner?.isScanning) scanner.stop().catch(() => undefined);
    };
  }, [active]);

  return (
    <div className="stack">
      {error && <p className="msg warn">{error}</p>}
      <div id={regionId} className="scanner" hidden={!active} />
      {active ? (
        <button type="button" onClick={() => setActive(false)}>
          Vypnout kameru
        </button>
      ) : (
        <button
          type="button"
          className="primary big"
          onClick={() => {
            setError(null);
            setActive(true);
          }}
        >
          Skenovat kamerou
        </button>
      )}
    </div>
  );
}
