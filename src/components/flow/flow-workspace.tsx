import { useEffect, useMemo, useState } from "react";
import { NumberStepper } from "./number-stepper";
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
import { CpChart } from "./cp-chart";
import { RunCompare } from "./run-compare";
import { addRun, makeRunRecord, type AirSettings, type RunRecord } from "@/lib/flow/compare";
import { ImportPanel } from "./import-panel";
import { TunnelCanvas } from "./tunnel-canvas";

type Sweep = { a: number; cl: number; cd: number };

/** Lift and drag across angle of attack, every 2 degrees (13 solves). */
function runSweep(profile: FlowProfile, base: TunnelConditions): Sweep[] {
  const pts: Sweep[] = [];
  for (let a = -8; a <= 16; a += 2) {
    const o = solveFlow(profile, { ...base, alphaDeg: a }, { withField: false });
    pts.push({ a, cl: o.panel.cl, cd: o.panel.cdEstimate });
  }
  return pts;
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

  const onRun = (next: TunnelConditions, nextAir: AirSettings) => {
    setConditions(next);
    setAir(nextAir);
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
      <header className="flow-hero">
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
          <EditorPanel conditions={conditions} onRun={onRun} solving={solving} hasShape={!!selected} />
          <div className="flow-panel">
            <div className="flow-panel-head"><h2>View</h2></div>
            <div className="flow-seg" role="group" aria-label="Flow visualisation">
              <button type="button" className="flow-seg-btn" aria-pressed={visualization === "smoke"} onClick={() => setVisualization("smoke")}>Smoke</button>
              <button type="button" className="flow-seg-btn" aria-pressed={visualization === "particles"} onClick={() => setVisualization("particles")}>Particles</button>
            </div>
            <label className="flow-check">
              <input type="checkbox" checked={showStreamlines} onChange={(e) => setShowStreamlines(e.target.checked)} />
              Streamlines
            </label>
            <div style={{ marginTop: 10 }}>
              <NumberStepper label="Zoom" value={zoom} min={0.7} max={2.2} step={0.05} decimals={2} onChange={setZoom} />
            </div>
          </div>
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
            caption={selected ? `${selected.name} · α ${conditions.alphaDeg >= 0 ? "+" : ""}${conditions.alphaDeg.toFixed(1)}° · V∞ ${conditions.freestreamMs} m/s` : ""}
          />

          <div className="flow-telemetry glass glass-card">
            <div className="flow-telemetry-bar">
              <h2 className="flow-telemetry-title">Aerodynamic telemetry</h2>
              
            </div>
            {selected && solution ? (
              <>
                <dl className="flow-readout flow-readout-kpi">
                  <div>
                    <dt>Cl</dt>
                    <dd className="flow-kpi-sky">{solution.panel.cl.toFixed(3)}</dd>
                  </div>
                  <div>
                    <dt>Cd</dt>
                    <dd className="flow-kpi-amber">{solution.panel.cdEstimate.toFixed(4)}</dd>
                  </div>
                  <div>
                    <dt>L/D</dt>
                    <dd className="flow-kpi-emerald">{solution.panel.ld.toFixed(1)}</dd>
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

                <div className="flow-charts">
                  <div className="flow-chart-wrap">
                    <p className="flow-chart-label">
                      Cl vs α{compare ? ` — A: ${selected.name} / B: ${compare.name}` : ""}
                    </p>
                    <ClAlphaChart
                      sweepA={sweepA}
                      sweepB={sweepB}
                      alpha={conditions.alphaDeg}
                      cl={solution.panel.cl}
                    />
                  </div>
                  <div className="flow-chart-wrap">
                    <p className="flow-chart-label">Drag polar (Cd vs Cl)</p>
                    <PolarChart sweep={sweepA} cl={solution.panel.cl} cd={solution.panel.cdEstimate} />
                  </div>
                  <div className="flow-chart-wrap">
                    <p className="flow-chart-label">Pressure coefficient, Cp vs x/c</p>
                    <CpChart midpoints={solution.panel.midpoints} cp={solution.panel.cp} />
                  </div>
                </div>

                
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
    </div>
  );
}

function ClAlphaChart({
  sweepA,
  sweepB,
  alpha,
  cl,
}: {
  sweepA: { a: number; cl: number }[];
  sweepB: { a: number; cl: number }[];
  alpha: number;
  cl: number;
}) {
  const w = 340;
  const h = 130;
  const pad = { l: 30, r: 10, t: 10, b: 22 };
  const minA = -8, maxA = 16, minCl = -0.8, maxCl = 2.0;
  const x = (a: number) => pad.l + ((a - minA) / (maxA - minA)) * (w - pad.l - pad.r);
  const y = (c: number) => pad.t + (1 - (c - minCl) / (maxCl - minCl)) * (h - pad.t - pad.b);
  const path = (sweep: { a: number; cl: number }[]) =>
    sweep.map((p, i) => `${i === 0 ? "M" : "L"} ${x(p.a).toFixed(1)} ${y(p.cl).toFixed(1)}`).join(" ");
  return (
    <svg className="flow-chart" viewBox={`0 0 ${w} ${h}`} width="100%" height={h}>
      <line x1={pad.l} x2={w - pad.r} y1={y(0)} y2={y(0)} stroke="rgba(148,163,184,0.35)" />
      <line x1={x(0)} x2={x(0)} y1={pad.t} y2={h - pad.b} stroke="rgba(148,163,184,0.35)" />
      <path d={path(sweepA)} fill="none" stroke="#38bdf8" strokeWidth="2" />
      {sweepB.length > 0 ? (
        <path d={path(sweepB)} fill="none" stroke="#fbbf24" strokeWidth="2" strokeDasharray="4 3" />
      ) : null}
      <circle cx={x(alpha)} cy={y(cl)} r={4} fill="#38bdf8" stroke="#fff" strokeWidth="1.2" />
      <text x={pad.l} y={h - 4} fill="rgba(148,163,184,0.8)" fontSize="10">−8°</text>
      <text x={w - pad.r - 18} y={h - 4} fill="rgba(148,163,184,0.8)" fontSize="10">16°</text>
    </svg>
  );
}

function PolarChart({
  sweep,
  cl,
  cd,
}: {
  sweep: { cl: number; cd: number }[];
  cl: number;
  cd: number;
}) {
  const w = 340;
  const h = 130;
  const pad = { l: 34, r: 10, t: 10, b: 22 };
  const minCd = 0, maxCd = 0.12, minCl = -0.8, maxCl = 2.0;
  const x = (c: number) => pad.l + ((Math.min(maxCd, c) - minCd) / (maxCd - minCd)) * (w - pad.l - pad.r);
  const y = (c: number) => pad.t + (1 - (c - minCl) / (maxCl - minCl)) * (h - pad.t - pad.b);
  const d = sweep
    .map((p, i) => `${i === 0 ? "M" : "L"} ${x(p.cd).toFixed(1)} ${y(p.cl).toFixed(1)}`)
    .join(" ");
  return (
    <svg className="flow-chart" viewBox={`0 0 ${w} ${h}`} width="100%" height={h}>
      <line x1={pad.l} x2={w - pad.r} y1={y(0)} y2={y(0)} stroke="rgba(148,163,184,0.35)" />
      <line x1={pad.l} x2={pad.l} y1={pad.t} y2={h - pad.b} stroke="rgba(148,163,184,0.35)" />
      <path d={d} fill="none" stroke="#fbbf24" strokeWidth="2" />
      <circle cx={x(cd)} cy={y(cl)} r={4} fill="#fbbf24" stroke="#fff" strokeWidth="1.2" />
      <text x={pad.l} y={h - 4} fill="rgba(148,163,184,0.8)" fontSize="10">Cd</text>
    </svg>
  );
}
