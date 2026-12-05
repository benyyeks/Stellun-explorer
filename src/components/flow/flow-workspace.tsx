import { useEffect, useMemo, useState } from "react";
import { loadFlowProfiles } from "@/lib/flow/profiles";
import { solveFlow } from "@/lib/flow/panel-solver";
import {
  DEFAULT_CONDITIONS,
  reynolds,
  type FlowKind,
  type FlowProfile,
  type SolverOutput,
  type TunnelConditions,
} from "@/lib/flow/types";
import { LibraryPanel } from "./library-panel";
import { EditorPanel } from "./editor-panel";
import { RunCompare } from "./run-compare";
import { addRun, makeRunRecord, type AirSettings, type RunRecord } from "@/lib/flow/compare";
import { ImportPanel } from "./import-panel";
import { TunnelCanvas } from "./tunnel-canvas";
import { PlotDialog } from "./plot-dialog";
import {
  buildCpSeries,
  buildSweepSeries,
  type PlotAxis,
  type SweepPoint,
} from "@/lib/flow/plot-system";

type Sweep = { a: number; cl: number; cd: number; cm: number; ld: number; re: number; separated: boolean };

/** Coefficients across angle of attack (1° steps for smooth charts). */
function runSweep(profile: FlowProfile, base: TunnelConditions): Sweep[] {
  const pts: Sweep[] = [];
  for (let a = -8; a <= 16; a += 2) {
    const o = solveFlow(profile, { ...base, alphaDeg: a }, { withField: false });
    pts.push({
      a,
      cl: o.panel.cl,
      cd: o.panel.cdEstimate,
      cm: o.panel.cm,
      ld: o.panel.ld,
      re: reynolds({ ...base, alphaDeg: a }),
      separated: o.panel.separated,
    });
  }
  return pts;
}

function toSweepPoints(s: Sweep[]): SweepPoint[] {
  return s.map((p) => ({
    alpha: p.a,
    cl: p.cl,
    cd: p.cd,
    cm: p.cm,
    ld: p.ld,
    re: p.re,
    separated: p.separated,
  }));
}

export function FlowWorkspace() {
  const [profiles, setProfiles] = useState<FlowProfile[]>([]);
  const [catalogSource, setCatalogSource] = useState<"catalog" | "local">("local");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<FlowKind | "all">("all");
  const [selected, setSelected] = useState<FlowProfile | null>(null);
  const [compare, setCompare] = useState<FlowProfile | null>(null);
  const [conditions, setConditions] = useState<TunnelConditions>(DEFAULT_CONDITIONS);
  const [solution, setSolution] = useState<SolverOutput | null>(null);
  const [solving, setSolving] = useState(false);
  const [solveError, setSolveError] = useState<string | null>(null);
  const [showStreamlines, setShowStreamlines] = useState(false);
  const [visualization, setVisualization] = useState<"smoke" | "particles">("smoke");
  const [zoom, setZoom] = useState(1);
  const [runs, setRuns] = useState<RunRecord[]>([]);
  const [air, setAir] = useState<AirSettings>({ altitudeFt: 0, tempC: 15, humidityPct: 0 });
  const [plotOpen, setPlotOpen] = useState(false);

  const onRun = (next: TunnelConditions, nextAir: AirSettings) => {
    setConditions(next);
    setAir(nextAir);
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
    window.requestAnimationFrame(() => {
      document.getElementById("flow-tunnel-view")?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    });
  };

  const saveRun = () => {
    if (!selected || !solution) return;
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setRuns((prev) =>
      addRun(prev, {
        ...makeRunRecord({ id, label: "", profileName: selected.name, conditions: solution.conditions, air, solution }),
        label: `Run ${prev.length + 1}`,
      }),
    );
  };

  useEffect(() => {
    let alive = true;
    void (async () => {
      setLoading(true);
      const res = await loadFlowProfiles();
      if (!alive) return;
      setProfiles(res.profiles);
      setCatalogSource(res.source);
      setLoadError(res.error ?? null);
      setSelected((prev) => prev ?? res.profiles[0] ?? null);
      setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!selected) {
      setSolution(null);
      return;
    }
    let cancelled = false;
    setSolving(true);
    setSolveError(null);
    const timer = window.setTimeout(() => {
      try {
        const out = solveFlow(selected, conditions);
        if (!cancelled) {
          setSolution(out);
          setSolving(false);
        }
      } catch (e) {
        if (!cancelled) {
          setSolveError(e instanceof Error ? e.message : "Solve failed");
          setSolving(false);
        }
      }
    }, 80);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [selected, conditions]);

  const re = useMemo(() => reynolds(conditions), [conditions]);

  const [sweepA, setSweepA] = useState<Sweep[]>([]);
  const [sweepB, setSweepB] = useState<Sweep[]>([]);

  // The sweeps solve the panel model many times. They run after the page has painted, so the controls stay responsive.
  useEffect(() => {
    if (!selected) {
      setSweepA([]);
      return;
    }
    const id = window.setTimeout(() => setSweepA(runSweep(selected, conditions)), 0);
    return () => window.clearTimeout(id);
  }, [selected, conditions.chordM, conditions.freestreamMs, conditions.nu]);

  useEffect(() => {
    if (!compare) {
      setSweepB([]);
      return;
    }
    const id = window.setTimeout(() => setSweepB(runSweep(compare, conditions)), 0);
    return () => window.clearTimeout(id);
  }, [compare, conditions.chordM, conditions.freestreamMs, conditions.nu]);

  const onImport = (p: FlowProfile) => {
    setProfiles((prev) => [p, ...prev.filter((x) => x.id !== p.id)]);
    setSelected(p);
  };

  return (
    <div className="flow-workspace">
      <header className="flow-hero flow-hero-banner">
        <p className="flow-kicker">Engineering lab</p>
        <h1>2D Flow Tunnel</h1>
        <p className="flow-lead">Set the angle, speed and air, then press Run simulation. The flow, the boundary layer and the wake update with each run.</p>
      </header>

      {loadError ? (
        <p className="flow-banner" role="status">
          Catalog read failed ({loadError}). Showing local shapes instead.
        </p>
      ) : null}
      {solveError ? (
        <p className="flow-banner" role="alert">
          Solver error: {solveError}
        </p>
      ) : null}

      <div className="flow-layout">
        <aside className="flow-sidebar">
          {loading ? (
            <div className="flow-panel">
              <p className="flow-empty">Loading library…</p>
            </div>
          ) : (
            <LibraryPanel
              profiles={profiles}
              selectedId={selected?.id ?? null}
              compareId={compare?.id ?? null}
              filter={filter}
              catalogSource={catalogSource}
              onFilter={setFilter}
              onSelect={setSelected}
              onCompare={setCompare}
            />
          )}
          <ImportPanel onImport={onImport} />
          <EditorPanel
            conditions={conditions}
            onRun={onRun}
            solving={solving}
            hasShape={!!selected}
            visualization={visualization}
            onVisualization={setVisualization}
            showStreamlines={showStreamlines}
            onShowStreamlines={setShowStreamlines}
          />
          
        </aside>

        <section className="flow-main" aria-label="Tunnel">
          <TunnelCanvas
            solution={solution}
            kind={selected?.kind ?? "airfoil"}
            profileName={selected?.name ?? ""}
            visualization={visualization}
            showStreamlines={showStreamlines}
            zoom={zoom}
            solving={solving}
            caption={selected ? `${selected.name} · α ${conditions.alphaDeg >= 0 ? "+" : ""}${conditions.alphaDeg.toFixed(1)}° · V∞ ${conditions.freestreamMs} m/s${solution?.panel.separated ? " · post-stall flow not modelled" : ""}` : ""}
          />
          <div className="flow-zoom">
            <label htmlFor="flow-zoom-range">Zoom <span className="flow-zoom-value">{zoom.toFixed(2)}×</span></label>
            <input id="flow-zoom-range" type="range" min={0.7} max={2.2} step={0.05} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} />
          </div>

          <div className="flow-telemetry glass glass-card">
            <div className="flow-telemetry-bar">
              <h2 className="flow-telemetry-title">Aerodynamic telemetry</h2>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setPlotOpen(true)}>
                Plot graph
              </button>
            </div>
            {selected && solution ? (
              <>
                <dl className="flow-readout flow-readout-kpi">
                  <div>
                    <dt>Cl</dt>
                    <dd className={solution.panel.separated ? "flow-kpi-danger" : "flow-kpi-value"}>
                      {solution.panel.cl.toFixed(3)}
                    </dd>
                  </div>
                  <div>
                    <dt>Cd</dt>
                    <dd className="flow-kpi-value">{solution.panel.cdEstimate.toFixed(4)}</dd>
                  </div>
                  <div>
                    <dt>L/D</dt>
                    <dd className="flow-kpi-value">{solution.panel.ld.toFixed(1)}</dd>
                  </div>
                  <div>
                    <dt>Cm (c/4)</dt>
                    <dd>{solution.panel.cm.toFixed(3)}</dd>
                  </div>
                  <div>
                    <dt>Re</dt>
                    <dd>{re > 0 ? re.toExponential(2) : "—"}</dd>
                  </div>
                  <div>
                    <dt>α_L0</dt>
                    <dd>{solution.panel.alphaL0Deg.toFixed(1)}°</dd>
                  </div>
                </dl>

                <p className="flow-note">
                  Use <strong>Plot graph</strong> for Cl–α, drag polar, Cp, custom axes, legends and PNG/CSV export
                  {compare ? " (includes A/B comparison series)." : "."}
                </p>
                {solution.panel.cdMethod ? (
                  <p className="flow-cd-method">{solution.panel.cdMethod}</p>
                ) : null}
              </>
            ) : (
              <p className="flow-empty">{solving ? "Solving…" : "Select a shape to run the tunnel."}</p>
            )}
          </div>

          <RunCompare
            runs={runs}
            canSave={!!selected && !!solution && !solving}
            onSave={saveRun}
            onRemove={(id) => setRuns((prev) => prev.filter((r) => r.id !== id))}
            onClear={() => setRuns([])}
          />
        </section>
      </div>
      <PlotDialog
        open={plotOpen}
        onClose={() => setPlotOpen(false)}
        resolveSeries={(x: PlotAxis, y: PlotAxis) => {
          if (x === "x_c" || y === "x_c" || x === "cp" || y === "cp") {
            if (!solution) return [];
            const s = buildCpSeries(solution.panel.midpoints, solution.panel.cp, selected?.name ?? "Cp");
            if (x === "x_c" && y === "cp") return [s];
            // swap if needed
            return [{ ...s, points: s.points.map((p) => ({ x: p.y, y: p.x })) }];
          }
          const sweeps: { id: string; label: string; points: SweepPoint[] }[] = [];
          if (selected && sweepA.length) {
            sweeps.push({ id: "a", label: selected.name, points: toSweepPoints(sweepA) });
          }
          if (compare && sweepB.length) {
            sweeps.push({ id: "b", label: compare.name, points: toSweepPoints(sweepB) });
          }
          return buildSweepSeries(sweeps, x, y);
        }}
      />
    </div>
  );
}

