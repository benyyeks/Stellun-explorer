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
import { TunnelCanvas } from "./tunnel-canvas";

export function FlowWorkspace() {
  const [profiles, setProfiles] = useState<FlowProfile[]>([]);
  const [catalogSource, setCatalogSource] = useState<"catalog" | "local">("local");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<FlowKind | "all">("all");
  const [selected, setSelected] = useState<FlowProfile | null>(null);
  const [conditions, setConditions] =
    useState<TunnelConditions>(DEFAULT_CONDITIONS);
  const [solution, setSolution] = useState<SolverOutput | null>(null);
  const [solving, setSolving] = useState(false);
  const [solveError, setSolveError] = useState<string | null>(null);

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

  // Debounced client-side solve when shape or conditions change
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
    }, 120);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [selected, conditions]);

  const re = useMemo(() => reynolds(conditions), [conditions]);

  return (
    <div className="flow-workspace">
      <header className="flow-hero">
        <p className="flow-kicker">Engineering lab</p>
        <h1>2D Flow Tunnel</h1>
        <p className="flow-lead">
          Pick a section, set angle of attack and speed, and inspect surface
          pressure trends with fine smoke layers. The core is a 2D steady
          vortex-panel model — educational, not a full 3D aircraft CFD run.
        </p>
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
              filter={filter}
              catalogSource={catalogSource}
              onFilter={setFilter}
              onSelect={setSelected}
            />
          )}
          <EditorPanel conditions={conditions} onChange={setConditions} />
        </aside>

        <section className="flow-main" aria-label="Tunnel">
          <TunnelCanvas
            profile={selected}
            conditions={conditions}
            solution={solution}
            solving={solving}
          />
          <div className="flow-telemetry glass glass-card">
            <h2 className="flow-telemetry-title">Readout</h2>
            {selected && solution ? (
              <>
                <dl className="flow-readout">
                  <div>
                    <dt>Shape</dt>
                    <dd>{selected.name}</dd>
                  </div>
                  <div>
                    <dt>α</dt>
                    <dd>{conditions.alphaDeg.toFixed(1)}°</dd>
                  </div>
                  <div>
                    <dt>Re</dt>
                    <dd>{re > 0 ? re.toExponential(2) : "—"}</dd>
                  </div>
                  <div>
                    <dt>Cl</dt>
                    <dd>{solution.panel.cl.toFixed(3)}</dd>
                  </div>
                  <div>
                    <dt>Cm (c/4)</dt>
                    <dd>{solution.panel.cm.toFixed(3)}</dd>
                  </div>
                  <div>
                    <dt>Cd (est.)</dt>
                    <dd>{solution.panel.cdEstimate.toFixed(3)}</dd>
                  </div>
                  <div>
                    <dt>Status</dt>
                    <dd>
                      {solution.panel.separated
                        ? "Separation risk"
                        : solving
                          ? "Solving…"
                          : "Attached (model)"}
                    </dd>
                  </div>
                </dl>
                <ul className="flow-assumptions">
                  {solution.panel.assumptions.map((a) => (
                    <li key={a}>{a}</li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="flow-empty">
                {solving ? "Solving…" : "Select a shape to run the tunnel."}
              </p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
