import type { TunnelConditions } from "@/lib/flow/types";
import { reynolds } from "@/lib/flow/types";

type Props = {
  conditions: TunnelConditions;
  onChange: (next: TunnelConditions) => void;
};

export function EditorPanel({ conditions, onChange }: Props) {
  const re = reynolds(conditions);
  const set = (patch: Partial<TunnelConditions>) => onChange({ ...conditions, ...patch });

  return (
    <div className="flow-panel">
      <div className="flow-panel-head">
        <h2>Tunnel controls</h2>
        <span className="flow-meta">Re {re > 0 ? re.toExponential(2) : "—"}</span>
      </div>
      <div className="flow-fields">
        <label className="flow-field">
          <span>
            Angle of attack α ({conditions.alphaDeg >= 0 ? "+" : ""}
            {conditions.alphaDeg.toFixed(1)}°)
          </span>
          <input
            type="range"
            min={-10}
            max={20}
            step={0.5}
            value={conditions.alphaDeg}
            onChange={(e) => set({ alphaDeg: Number(e.target.value) })}
          />
        </label>
        <label className="flow-field">
          <span>Freestream V∞ ({conditions.freestreamMs} m/s)</span>
          <input
            type="range"
            min={10}
            max={120}
            step={2}
            value={conditions.freestreamMs}
            onChange={(e) => set({ freestreamMs: Number(e.target.value) })}
          />
        </label>
        <label className="flow-field">
          <span>Chord / scale ({conditions.chordM.toFixed(2)} m)</span>
          <input
            type="range"
            min={0.2}
            max={3}
            step={0.05}
            value={conditions.chordM}
            onChange={(e) => set({ chordM: Number(e.target.value) })}
          />
        </label>
      </div>
    </div>
  );
}
