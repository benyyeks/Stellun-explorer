import type { FlowKind, FlowProfile } from "@/lib/flow/types";

const KINDS: { id: FlowKind | "all"; label: string }[] = [
  { id: "all", label: "All" },
  { id: "airfoil", label: "Airfoils" },
  { id: "cylinder", label: "Cylinder" },
  { id: "ellipse", label: "Ellipse" },
  { id: "bluff", label: "Bluff" },
  { id: "custom", label: "Custom" },
];

type Props = {
  profiles: FlowProfile[];
  selectedId: string | null;
  filter: FlowKind | "all";
  catalogSource: "catalog" | "local";
  onFilter: (k: FlowKind | "all") => void;
  onSelect: (p: FlowProfile) => void;
};

export function LibraryPanel({
  profiles,
  selectedId,
  filter,
  catalogSource,
  onFilter,
  onSelect,
}: Props) {
  const list =
    filter === "all" ? profiles : profiles.filter((p) => p.kind === filter);

  return (
    <div className="flow-panel">
      <div className="flow-panel-head">
        <h2>Library</h2>
        <span className="flow-meta">
          {catalogSource === "catalog" ? "Supabase" : "Local fallback"}
        </span>
      </div>
      <div className="flow-filters" role="tablist" aria-label="Shape kind">
        {KINDS.map((k) => (
          <button
            key={k.id}
            type="button"
            role="tab"
            aria-selected={filter === k.id}
            className={filter === k.id ? "is-active" : undefined}
            onClick={() => onFilter(k.id)}
          >
            {k.label}
          </button>
        ))}
      </div>
      <ul className="flow-library-list">
        {list.length === 0 ? (
          <li className="flow-empty">No shapes in this filter.</li>
        ) : (
          list.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                className={
                  "flow-library-item" + (selectedId === p.id ? " is-selected" : "")
                }
                onClick={() => onSelect(p)}
              >
                <span className="flow-library-name">{p.name}</span>
                <span className="flow-library-kind">{p.kind}</span>
                {p.description ? (
                  <span className="flow-library-desc">{p.description}</span>
                ) : null}
              </button>
            </li>
          ))
        )}
      </ul>
    </div>
  );
}
