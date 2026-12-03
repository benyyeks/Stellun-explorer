import { useState } from "react";
import { parseDatCoordinates } from "@/lib/flow/import-dat";
import type { FlowProfile } from "@/lib/flow/types";

type Props = {
  onImport: (profile: FlowProfile) => void;
};

export function ImportPanel({ onImport }: Props) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleFile = async (file: File | null) => {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const text = await file.text();
      const profile = parseDatCoordinates(text);
      onImport(profile);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Import failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flow-panel">
      <div className="flow-panel-head">
        <h2>Import shape</h2>
      </div>
      <p className="flow-note" style={{ marginTop: 0 }}>
        Selig / Lednicer .dat or two-column x y text. Coordinates are normalized to unit chord.
      </p>
      <label className="flow-import-btn">
        <input
          type="file"
          accept=".dat,.txt,.csv,text/plain"
          hidden
          disabled={busy}
          onChange={(e) => void handleFile(e.target.files?.[0] ?? null)}
        />
        {busy ? "Reading…" : "Choose .dat file"}
      </label>
      {error ? (
        <p className="flow-banner" role="alert" style={{ marginTop: 8 }}>
          {error}
        </p>
      ) : null}
    </div>
  );
}
