import { useState } from "react";
import type { TunnelConditions } from "@/lib/flow/types";
import { reynolds } from "@/lib/flow/types";
import { airProperties, feetToMeters } from "@/lib/flow/atmosphere";
import type { AirSettings } from "@/lib/flow/compare";
import { NumberStepper } from "./number-stepper";

type Props = {
  conditions: TunnelConditions; // the last run
  onRun: (next: TunnelConditions, air: AirSettings) => void;
  solving: boolean;
  hasShape: boolean;
  visualization: "smoke" | "particles";
  onVisualization: (v: "smoke" | "particles") => void;
  showStreamlines: boolean;
  onShowStreamlines: (v: boolean) => void;
};

type Draft = AirSettings & { alphaDeg: number; freestreamMs: number; chordM: number };

const fmt = (x: number, d: number) => (Number.isFinite(x) ? x.toFixed(d) : "—");

function Switch({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint: string }) {
  return (
    <div className="flow-switch-row">
      <span className="flow-switch-text">
        <span className="flow-switch-label" id={`switch-${label}`}>{label}</span>
        <span className="flow-switch-hint">{hint}</span>
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={`switch-${label}`}
        className={`flow-switch${checked ? " is-on" : ""}`}
        onClick={() => onChange(!checked)}
      >
        <span className="flow-switch-knob" />
      </button>
    </div>
  );
}

/** Values are edited as a draft. The tunnel only changes when Run simulation is pressed. No input is clamped. */
export function EditorPanel({
  conditions,
  onRun,
  solving,
  hasShape,
  visualization,
  onVisualization,
  showStreamlines,
  onShowStreamlines,
}: Props) {
  const re = reynolds(conditions);
  const [draft, setDraft] = useState<Draft>(() => ({
    alphaDeg: conditions.alphaDeg,
    freestreamMs: conditions.freestreamMs,
    chordM: conditions.chordM,
    altitudeFt: 0,
    tempC: 15,
    humidityPct: 0,
  }));

  const altitudeM = feetToMeters(draft.altitudeFt);
  const air = airProperties({ altitudeM, tempC: draft.tempC, humidityPct: draft.humidityPct });
  const soundSpeed = Math.sqrt(1.4 * 287.05 * (draft.tempC + 273.15));
  const mach = draft.freestreamMs / soundSpeed;

  const dirty =
    draft.alphaDeg !== conditions.alphaDeg ||
    draft.freestreamMs !== conditions.freestreamMs ||
    draft.chordM !== conditions.chordM ||
    Math.abs(air.density - conditions.density) > 1e-4 ||
    Math.abs(air.nu - conditions.nu) > 1e-8;

  const run = () => {
    onRun(
      {
        ...conditions,
        alphaDeg: draft.alphaDeg,
        freestreamMs: draft.freestreamMs,
        chordM: draft.chordM,
        density: air.density,
        nu: air.nu,
      },
      { altitudeFt: draft.altitudeFt, tempC: draft.tempC, humidityPct: draft.humidityPct },
    );
  };

  return (
    <div className="flow-panel">
      <div className="flow-panel-head">
        <h2>Tunnel controls</h2>
        <span className="flow-meta">Re {re > 0 ? re.toExponential(2) : "—"}</span>
      </div>
      <div className="flow-fields">
        <NumberStepper
          label={<>Angle of attack α ({draft.alphaDeg >= 0 ? "+" : ""}{fmt(draft.alphaDeg, 1)}°)</>}
          value={draft.alphaDeg}
          step={0.5}
          decimals={1}
          onChange={(v) => setDraft({ ...draft, alphaDeg: v })}
        />
        <NumberStepper
          label={<>Freestream V∞ ({draft.freestreamMs} m/s)</>}
          value={draft.freestreamMs}
          step={2}
          onChange={(v) => setDraft({ ...draft, freestreamMs: v })}
        />
        <NumberStepper
          label={<>Chord / scale ({fmt(draft.chordM, 2)} m)</>}
          value={draft.chordM}
          step={0.05}
          decimals={2}
          onChange={(v) => setDraft({ ...draft, chordM: v })}
        />
        <NumberStepper
          label={<>Altitude (ft) — {fmt(altitudeM, 0)} m</>}
          value={draft.altitudeFt}
          step={500}
          decimals={0}
          onChange={(v) => setDraft({ ...draft, altitudeFt: v })}
        />
        <NumberStepper
          label="Air temperature (°C)"
          value={draft.tempC}
          step={1}
          decimals={0}
          onChange={(v) => setDraft({ ...draft, tempC: v })}
        />
        <NumberStepper
          label="Relative humidity (%)"
          value={draft.humidityPct}
          step={5}
          decimals={0}
          onChange={(v) => setDraft({ ...draft, humidityPct: v })}
        />
      </div>
      <p className="flow-air-readout" aria-live="polite">
        Air: ρ {fmt(air.density, 4)} kg/m³ · ν {Number.isFinite(air.nu) ? air.nu.toExponential(3) : "—"} m²/s · p{" "}
        {fmt(air.pressurePa / 1000, 2)} kPa · Mach {fmt(mach, 3)}
      </p>
      <Switch
        label="Particles"
        hint={visualization === "particles" ? "Showing particles" : "Showing smoke"}
        checked={visualization === "particles"}
        onChange={(on) => onVisualization(on ? "particles" : "smoke")}
      />
      <Switch label="Streamlines" hint="Off by default" checked={showStreamlines} onChange={onShowStreamlines} />
      <div className="flow-run-block">
        <button type="button" className="flow-run-primary" onClick={run} disabled={!hasShape || solving}>
          {solving ? "Solving…" : "Run simulation"}
        </button>
        <p className="flow-run-status" role="status">
          {!hasShape
            ? "Select a shape in the library first."
            : dirty
              ? "Values changed. Press Run simulation to apply them."
              : "Showing the latest run."}
        </p>
      </div>
    </div>
  );
}
