"use client";

import JsBarcode from "jsbarcode";
import { useEffect, useRef, useState } from "react";

type Part = { code: string; name: string };

function Barcode({ value }: { value: string }) {
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    if (ref.current) JsBarcode(ref.current, value, { format: "CODE128", height: 50, fontSize: 14, margin: 4 });
  }, [value]);
  return <svg ref={ref} />;
}

export function Labels({ parts }: { parts: Part[] }) {
  const [selected, setSelected] = useState<Set<string>>(() => new Set(parts.map((p) => p.code)));
  const [copies, setCopies] = useState(1);
  const chosen = parts.filter((p) => selected.has(p.code));

  return (
    <>
      <div className="card no-print stack">
        <div className="row">
          <button type="button" onClick={() => setSelected(new Set(parts.map((p) => p.code)))}>
            Vybrat vše
          </button>
          <button type="button" onClick={() => setSelected(new Set())}>
            Zrušit výběr
          </button>
          <div className="field" style={{ maxWidth: 140 }}>
            <label htmlFor="copies">Kopií</label>
            <input
              id="copies"
              type="number"
              min={1}
              max={50}
              value={copies}
              onChange={(e) => setCopies(Math.min(50, Math.max(1, Number(e.target.value) || 1)))}
            />
          </div>
          <button type="button" className="primary" onClick={() => window.print()} disabled={chosen.length === 0}>
            Tisknout ({chosen.length * copies})
          </button>
        </div>
        <div className="grid small">
          {parts.map((p) => (
            <label key={p.code} style={{ fontWeight: 400 }}>
              <input
                type="checkbox"
                checked={selected.has(p.code)}
                onChange={(e) => {
                  const next = new Set(selected);
                  if (e.target.checked) next.add(p.code);
                  else next.delete(p.code);
                  setSelected(next);
                }}
              />{" "}
              {p.code} {p.name}
            </label>
          ))}
        </div>
      </div>
      <div className="labels">
        {chosen.flatMap((p) =>
          Array.from({ length: copies }, (_, i) => (
            <div key={`${p.code}-${i}`} className="label-item">
              <div className="small">{p.name}</div>
              <Barcode value={p.code} />
            </div>
          )),
        )}
      </div>
    </>
  );
}
