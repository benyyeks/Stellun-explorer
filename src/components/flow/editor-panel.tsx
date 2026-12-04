import { useState } from "react";
import type { TunnelConditions } from "@/lib/flow/types";
import { reynolds } from "@/lib/flow/types";
import { airProperties, ALTITUDE_MAX_FT, feetToMeters } from "@/lib/flow/atmosphere";
import type { AirSettings } from "@/lib/flow/compare";
import { NumberStepper } from "./number-stepper";

type Props = {
  conditions: TunnelConditions; // the last run
  onRun: (next: TunnelConditions, air: AirSettings) => void;
  solving: boolean;
  hasShape: boolean;
};

type Draft = AirSettings & { alphaDeg: number; freestreamMs: number; chordM: number };

/** Values are edited as a draft. The solver only runs when Run simulation is pressed. */
export function EditorPanel({ conditions, onRun, solving, hasShape }: Props) {
  const re = reynolds(conditions);
  const [draft, setDraft] = useState<Draft>(() => ({
    alphaDeg: conditions.alphaDeg,
    freestreamMs: conditions.freestreamMs,
    chordM: conditions.chordM,
    altitudeFt: 0,
    tempC: 15,
    humidityPct: 0,
  }));

  const air = airProperties({
    altitudeM: feetToMeters(draft.altitudeFt),
    tempC: draft.tempC,
    humidityPct: draft.humidityPct,
  });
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
          label={<>Angle of attack α ({draft.alphaDeg >= 0 ? "+" : ""}{draft.alphaDeg.toFixed(1)}°)</>}
          value={draft.alphaDeg}
          min={-10}
          max={20}
          step={0.5}
          onChange={(v) => setDraft({ ...draft, alphaDeg: v })}
        />
        <NumberStepper
          label={<>Freestream V∞ ({draft.freestreamMs} m/s)</>}
          value={draft.freestreamMs}
          min={10}
          max={120}
          step={2}
          onChange={(v) => setDraft({ ...draft, freestreamMs: v })}
        />
        <NumberStepper
          label={<>Chord / scale ({draft.chordM.toFixed(2)} m)</>}
          value={draft.chordM}
          min={0.2}
          max={3}
          step={0.05}
          decimals={2}
          onChange={(v) => setDraft({ ...draft, chordM: v })}
        />
        <NumberStepper
          label={<>Altitude (ft) — {Math.round(feetToMeters(draft.altitudeFt))} m</>}
          value={draft.altitudeFt}
          min={0}
          max={ALTITUDE_MAX_FT}
          step={500}
          decimals={0}
          onChange={(v) => setDraft({ ...draft, altitudeFt: v })}
        />
        <NumberStepper
          label="Air temperature (°C)"
          value={draft.tempC}
          min={-40}
          max={50}
          step={1}
          decimals={0}
          onChange={(v) => setDraft({ ...draft, tempC: v })}
        />
        <NumberStepper
          label="Relative humidity (%)"
          value={draft.humidityPct}
          min={0}
          max={100}
          step={5}
          decimals={0}
          onChange={(v) => setDraft({ ...draft, humidityPct: v })}
        />
      </div>
      <p className="flow-air-readout" aria-live="polite">
        Air: ρ {air.density.toFixed(4)} kg/m³ · ν {air.nu.toExponential(3)} m²/s · p {(air.pressurePa / 1000).toFixed(2)} kPa
      </p>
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
