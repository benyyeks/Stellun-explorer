import { COMPARE_ROWS, MAX_RUNS, deltaFrom, runsToCsv, type RunRecord } from "@/lib/flow/compare";

type Props = {
  runs: RunRecord[];
  canSave: boolean;
  onSave: () => void;
  onRemove: (id: string) => void;
  onClear: () => void;
};

const signed = (x: number, digits: number) => `${x >= 0 ? "+" : ""}${x.toFixed(digits)}`;
const fmt = (x: number, digits: number) => (Number.isFinite(x) ? x.toFixed(digits) : "—");

/** Saved runs side by side. Results show the change from Run 1 (the first saved run). */
export function RunCompare({ runs, canSave, onSave, onRemove, onClear }: Props) {
  const base = runs[0];
  const inputRows: { label: string; value: (r: RunRecord) => string }[] = [
    { label: "Angle of attack α", value: (r) => `${r.alphaDeg.toFixed(1)}°` },
    { label: "Freestream V∞", value: (r) => `${r.freestreamMs} m/s` },
    { label: "Chord", value: (r) => `${r.chordM.toFixed(2)} m` },
    { label: "Altitude", value: (r) => `${Math.round(r.air.altitudeFt)} ft` },
    { label: "Air temperature", value: (r) => `${r.air.tempC} °C` },
    { label: "Relative humidity", value: (r) => `${r.air.humidityPct} %` },
    { label: "Air density ρ", value: (r) => `${r.densityKgM3.toFixed(4)} kg/m³` },
    { label: "Separation flag", value: (r) => (r.separated ? "Yes" : "No") },
  ];

  const exportCsv = () => {
    const csv = runsToCsv(runs);
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "stellun-run-comparison.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <section className="flow-compare glass glass-card" aria-label="Compare runs">
      <div className="flow-telemetry-bar">
        <h2 className="flow-telemetry-title">Compare runs</h2>
        <span className="flow-meta">{runs.length} of {MAX_RUNS} saved</span>
      </div>
      <div className="flow-run-actions">
        <button type="button" className="flow-run-button" onClick={onSave} disabled={!canSave || runs.length >= MAX_RUNS}>
          Save current run
        </button>
        <button type="button" className="flow-run-button" onClick={exportCsv} disabled={runs.length === 0}>
          Export CSV
        </button>
        {runs.length > 0 && (
          <button type="button" className="flow-run-link" onClick={onClear}>Clear all</button>
        )}
      </div>
      {runs.length === 0 ? (
        <p className="flow-empty">Run a simulation, then save it. Up to four runs can be compared. Results show the change from Run 1.</p>
      ) : (
        <div className="flow-run-scroll">
          <table className="flow-run-table">
            <thead>
              <tr>
                <th scope="col">Quantity</th>
                {runs.map((r) => (
                  <th scope="col" key={r.id}>
                    <span>{r.label}</span>
                    <button type="button" className="flow-run-remove" aria-label={`Remove ${r.label}`} onClick={() => onRemove(r.id)}>×</button>
                    <small className="flow-run-delta">{r.profileName}</small>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {inputRows.map((row) => (
                <tr key={row.label}>
                  <th scope="row">{row.label}</th>
                  {runs.map((r) => (
                    <td key={r.id}>{row.value(r)}</td>
                  ))}
                </tr>
              ))}
              {COMPARE_ROWS.map((row) => (
                <tr key={row.key}>
                  <th scope="row">{row.label}</th>
                  {runs.map((r, i) => {
                    const v = r[row.key];
                    const d = i > 0 && base ? deltaFrom(base[row.key], v) : null;
                    return (
                      <td key={r.id}>
                        {fmt(v, row.digits)}
                        {d && (
                          <small className="flow-run-delta">
                            {signed(d.abs, row.digits)}
                            {d.pct !== null ? ` (${signed(d.pct, 1)} %)` : ""}
                          </small>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
