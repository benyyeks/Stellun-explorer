import type { TunnelConditions } from "@/lib/flow/types";
import { NumberStepper } from "./number-stepper";
import { useState } from "react";
import { airProperties } from "@/lib/flow/atmosphere";
import { reynolds } from "@/lib/flow/types";

type Props = {
  conditions: TunnelConditions;
  onChange: (next: TunnelConditions) => void;
};

export function EditorPanel({ conditions, onChange }: Props) {
  const re = reynolds(conditions);
  const set = (patch: Partial<TunnelConditions>) => onChange({ ...conditions, ...patch });

  // Air: altitude, temperature and humidity set density and viscosity (ISA with humidity and Sutherland)
  const [air, setAir] = useState({ altitudeM: 0, tempC: 15, humidityPct: 0 });
  const applyAir = (next: { altitudeM: number; tempC: number; humidityPct: number }) => {
    setAir(next);
    const a = airProperties(next);
    set({ density: a.density, nu: a.nu });
  };

  return (
    <div className="flow-panel">
      <div className="flow-panel-head">
        <h2>Tunnel controls</h2>
        <span className="flow-meta">Re {re > 0 ? re.toExponential(2) : "—"}</span>
      </div>
      <div className="flow-fields">
        <NumberStepper
          label={<>
            Angle of attack α ({conditions.alphaDeg >= 0 ? "+" : ""}
            {conditions.alphaDeg.toFixed(1)}°)
          </>}
          value={conditions.alphaDeg}
          min={-10}
          max={20}
          step={0.5}
          onChange={(v) => set({ alphaDeg: v })}
        />
        <NumberStepper
          label={<>Freestream V∞ ({conditions.freestreamMs} m/s)</>}
          value={conditions.freestreamMs}
          min={10}
          max={120}
          step={2}
          onChange={(v) => set({ freestreamMs: v })}
        />
        <NumberStepper
          label={<>Chord / scale ({conditions.chordM.toFixed(2)} m)</>}
          value={conditions.chordM}
          min={0.2}
          max={3}
          step={0.05}
          onChange={(v) => set({ chordM: v })}
        />
        <NumberStepper label="Altitude (m)" value={air.altitudeM} min={0} max={11000} step={100} decimals={0}
          onChange={(v) => applyAir({ ...air, altitudeM: v })} />
        <NumberStepper label="Air temperature (°C)" value={air.tempC} min={-40} max={50} step={1} decimals={0}
          onChange={(v) => applyAir({ ...air, tempC: v })} />
        <NumberStepper label="Relative humidity (%)" value={air.humidityPct} min={0} max={100} step={5} decimals={0}
          onChange={(v) => applyAir({ ...air, humidityPct: v })} />
      </div>
    </div>
  );
}
