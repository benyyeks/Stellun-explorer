import { useEffect, useState, type ReactNode } from "react";

type Props = {
  label: ReactNode;
  value: number;
  step: number;
  /** Optional bounds. The inputs in the tunnel have none. */
  min?: number;
  max?: number;
  /** Minimum number of decimals shown. Typed values are kept exactly. */
  decimals?: number;
  onChange: (value: number) => void;
};

function formatValue(v: number, places?: number): string {
  if (!Number.isFinite(v)) return "—";
  const trimmed = String(parseFloat(v.toFixed(8)));
  if (places === undefined) return trimmed;
  const dec = (trimmed.split(".")[1] ?? "").length;
  return dec >= places ? trimmed : v.toFixed(places);
}

/** A number field with − and + toggles. Typed values are used exactly; the toggles move one step. */
export function NumberStepper({ label, value, step, min, max, decimals, onChange }: Props) {
  const [text, setText] = useState(formatValue(value, decimals));
  useEffect(() => {
    setText(formatValue(value, decimals));
  }, [value, decimals]);

  const bound = (v: number) => {
    let out = v;
    if (min !== undefined) out = Math.max(min, out);
    if (max !== undefined) out = Math.min(max, out);
    return out;
  };
  const apply = (v: number) => {
    const b = bound(v);
    onChange(b);
    setText(formatValue(b, decimals));
  };
  const commit = (raw: string) => {
    const n = Number(raw);
    if (raw.trim() === "" || !Number.isFinite(n)) {
      setText(formatValue(value, decimals));
      return;
    }
    apply(n);
  };
  const ariaLabel = typeof label === "string" ? label : "Value";
  const atMin = min !== undefined && value <= min;
  const atMax = max !== undefined && value >= max;

  return (
    <div className="flow-stepper">
      <span className="flow-stepper-label">{label}</span>
      <div className="flow-stepper-control">
        <button type="button" aria-label={`Decrease ${ariaLabel}`} onClick={() => apply(Number((value - step).toFixed(10)))} disabled={atMin}>
          −
        </button>
        <input
          inputMode="decimal"
          aria-label={ariaLabel}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={(e) => commit(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") commit((e.target as HTMLInputElement).value);
          }}
        />
        <button type="button" aria-label={`Increase ${ariaLabel}`} onClick={() => apply(Number((value + step).toFixed(10)))} disabled={atMax}>
          +
        </button>
      </div>
    </div>
  );
}
