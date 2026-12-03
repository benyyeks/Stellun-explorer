import type { TunnelConditions } from "@/lib/flow/types";
import { reynolds } from "@/lib/flow/types";

type Props = {
  conditions: TunnelConditions;
  onChange: (next: TunnelConditions) => void;
};

export function EditorPanel({ conditions, onChange }: Props) {
  const re = reynolds(conditions);

  const set = (patch: Partial<TunnelConditions>) =>
    onChange({ ...conditions, ...patch });

  return (
    <div className="flow-panel">
      <div className="flow-panel-head">
        <h2>Conditions</h2>
        <span className="flow-meta">Re {re > 0 ? re.toExponential(2) : "—"}</span>
      </div>
      <div className="flow-fields">
        <label className="flow-field">
          <span>Angle of attack α (°)</span>
          <input
            type="number"
            step={0.5}
            min={-20}
            max={25}
            value={conditions.alphaDeg}
            onChange={(e) => set({ alphaDeg: Number(e.target.value) })}
          />
        </label>
        <label className="flow-field">
          <span>Freestream U∞ (m/s)</span>
          <input
            type="number"
            step={1}
            min={1}
            max={300}
            value={conditions.freestreamMs}
            onChange={(e) => set({ freestreamMs: Number(e.target.value) })}
          />
        </label>
        <label className="flow-field">
          <span>Chord / scale (m)</span>
          <input
            type="number"
            step={0.05}
            min={0.05}
            max={10}
            value={conditions.chordM}
            onChange={(e) => set({ chordM: Number(e.target.value) })}
          />
        </label>
      </div>
      <p className="flow-note">
        Changes re-run the 2D panel solve after a short pause. Cd is only a
        rough educational estimate — treat Cl and Cp trends as the primary signal.
      </p>
    </div>
  );
}
