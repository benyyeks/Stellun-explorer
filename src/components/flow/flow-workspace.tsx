import { useEffect, useState } from "react";
import { loadFlowProfiles } from "@/lib/flow/profiles";
import {
  DEFAULT_CONDITIONS,
  type FlowKind,
  type FlowProfile,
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

  return (
    <div className="flow-workspace">
      <header className="flow-hero">
        <p className="flow-kicker">Engineering lab</p>
        <h1>2D Flow Tunnel</h1>
        <p className="flow-lead">
          Pick a section from the library, set angle of attack and speed, and
          inspect the shape in a 2D test section. Solver forces and smoke
          visualization install in the next steps. This is a 2D educational
          model — not a full 3D aircraft simulation.
        </p>
      </header>

      {loadError ? (
        <p className="flow-banner" role="status">
          Catalog read failed ({loadError}). Showing local shapes instead.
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
          <TunnelCanvas profile={selected} conditions={conditions} />
          <div className="flow-telemetry glass glass-card">
            <h2 className="flow-telemetry-title">Readout</h2>
            {selected ? (
              <dl className="flow-readout">
                <div>
                  <dt>Shape</dt>
                  <dd>{selected.name}</dd>
                </div>
                <div>
                  <dt>Kind</dt>
                  <dd>{selected.kind}</dd>
                </div>
                <div>
                  <dt>α</dt>
                  <dd>{conditions.alphaDeg.toFixed(1)}°</dd>
                </div>
                <div>
                  <dt>U∞</dt>
                  <dd>{conditions.freestreamMs} m/s</dd>
                </div>
                <div>
                  <dt>Cl / Cd</dt>
                  <dd className="flow-muted">Solver next step</dd>
                </div>
              </dl>
            ) : (
              <p className="flow-empty">No shape selected.</p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
