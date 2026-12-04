import { useEffect, useState, type ReactNode } from "react";

type Props = {
  label: ReactNode;
  value: number;
  min: number;
  max: number;
  step: number;
  decimals?: number;
  onChange: (value: number) => void;
};

/** A number field with − and + toggles. Type a value, or press a toggle to move one step. */
export function NumberStepper({ label, value, min, max, step, decimals, onChange }: Props) {
  const places = decimals ?? (step < 1 ? (String(step).split(".")[1] ?? "").length : 0);
  const [text, setText] = useState(value.toFixed(places));
  useEffect(() => {
    setText(value.toFixed(places));
  }, [value, places]);

  const clamp = (v: number) => Math.min(max, Math.max(min, Number((Math.round(v / step) * step).toFixed(places))));
  // The shown text always follows the clamped value, even when the parent value does not change.
  const set = (v: number) => {
    const next = clamp(v);
    onChange(next);
    setText(next.toFixed(places));
  };
  const commit = (raw: string) => {
    const n = Number(raw);
    if (!Number.isFinite(n) || raw.trim() === "") {
      setText(value.toFixed(places));
      return;
    }
    set(n);
  };
  const ariaLabel = typeof label === "string" ? label : "Value";

  return (
    <div className="flow-stepper">
      <span className="flow-stepper-label">{label}</span>
      <div className="flow-stepper-control">
        <button type="button" aria-label={`Decrease ${ariaLabel}`} onClick={() => set(value - step)} disabled={value <= min}>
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
        <button type="button" aria-label={`Increase ${ariaLabel}`} onClick={() => set(value + step)} disabled={value >= max}>
          +
        </button>
      </div>
    </div>
  );
}
