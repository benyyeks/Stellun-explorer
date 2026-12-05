/**
 * Plot builder — presets + custom X/Y.
 * Uses STELLUN glass panels and shared field/button styles.
 */
import { useMemo, useState } from "react";
import {
  AXIS_META,
  PLOT_PRESETS,
  type PlotAxis,
  type PlotPresetId,
  type PlotSeries,
  type PlotSpec,
} from "@/lib/flow/plot-system";
import { PlotChart } from "./plot-chart";

const AXES: PlotAxis[] = ["alpha", "cl", "cd", "cm", "ld", "re", "cp", "x_c"];

type Props = {
  open: boolean;
  onClose: () => void;
  resolveSeries: (x: PlotAxis, y: PlotAxis) => PlotSeries[];
};

export function PlotDialog({ open, onClose, resolveSeries }: Props) {
  const [presetId, setPresetId] = useState<PlotPresetId>("lift_curve");
  const [xAxis, setXAxis] = useState<PlotAxis>("alpha");
  const [yAxis, setYAxis] = useState<PlotAxis>("cl");
  const [spec, setSpec] = useState<PlotSpec | null>(null);

  const preset = useMemo(
    () => PLOT_PRESETS.find((p) => p.id === presetId) ?? PLOT_PRESETS[0]!,
    [presetId],
  );

  if (!open) return null;

  const onPickPreset = (id: PlotPresetId) => {
    setPresetId(id);
    const p = PLOT_PRESETS.find((x) => x.id === id);
    if (p && id !== "custom") {
      setXAxis(p.x);
      setYAxis(p.y);
      setSpec(null);
    }
  };

  const onPlot = () => {
    const series = resolveSeries(xAxis, yAxis);
    setSpec({
      title:
        presetId === "custom"
          ? `${AXIS_META[yAxis].label} vs ${AXIS_META[xAxis].label}`
          : preset.label,
      xAxis,
      yAxis,
      xLabel: AXIS_META[xAxis].label,
      yLabel: AXIS_META[yAxis].label,
      series,
    });
  };

  return (
    <div className="flow-plot-overlay" role="dialog" aria-modal="true" aria-label="Plot builder">
      <div className="flow-plot-modal flow-plot-modal-solid glass glass-card">
        <div className="flow-plot-modal-head">
          <div>
            <p className="flow-kicker" style={{ margin: 0 }}>Engineering lab</p>
            <h2>Plot graph</h2>
          </div>
          <button type="button" className="flow-plot-close" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>

        <div className="flow-plot-builder">
          <label className="flow-field">
            <span>Preset</span>
            <select value={presetId} onChange={(e) => onPickPreset(e.target.value as PlotPresetId)}>
              {PLOT_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
          <p className="flow-note" style={{ marginTop: 0 }}>
            {preset.description}
          </p>

          <div className="flow-plot-xy">
            <label className="flow-field">
              <span>X axis</span>
              <select
                value={xAxis}
                disabled={presetId !== "custom"}
                onChange={(e) => setXAxis(e.target.value as PlotAxis)}
              >
                {AXES.map((a) => (
                  <option key={a} value={a}>
                    {AXIS_META[a].label}
                  </option>
                ))}
              </select>
            </label>
            <label className="flow-field">
              <span>Y axis</span>
              <select
                value={yAxis}
                disabled={presetId !== "custom"}
                onChange={(e) => setYAxis(e.target.value as PlotAxis)}
              >
                {AXES.map((a) => (
                  <option key={a} value={a}>
                    {AXIS_META[a].label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <button type="button" className="btn btn-primary flow-plot-run" onClick={onPlot}>
            Plot
          </button>
        </div>

        {spec ? (
          <PlotChart title={spec.title} xAxis={spec.xAxis} yAxis={spec.yAxis} series={spec.series} />
        ) : (
          <p className="flow-empty">Choose a preset (or Custom), then press Plot.</p>
        )}
      </div>
    </div>
  );
}
