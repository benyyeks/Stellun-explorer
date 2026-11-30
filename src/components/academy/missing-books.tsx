import { useRef, useState } from "react";
import type { BookIndexEntry } from "@/lib/book-index";

/**
 * Shown when a book in this workspace was added on another device. Its file is not on this
 * device, so the student can re-upload it (highlights and chat carry on) or remove it from
 * every device.
 */
export function MissingBooks({
  missing,
  onReupload,
  onRemove,
}: {
  missing: BookIndexEntry[];
  onReupload: (entry: BookIndexEntry, file: File) => Promise<void>;
  onRemove: (entry: BookIndexEntry, deleteHighlights: boolean) => Promise<void>;
}) {
  const [later, setLater] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [drop, setDrop] = useState<Record<string, boolean>>({});
  const inputs = useRef<Record<string, HTMLInputElement | null>>({});

  if (missing.length === 0 || later) return null;

  const work = async (id: string, job: () => Promise<void>) => {
    setBusy(id);
    setError("");
    try {
      await job();
    } catch (err) {
      setError(err instanceof Error ? err.message : "That did not work. Try again.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="ac-missing" aria-label="Books not on this device">
      <div className="ac-missing-head">
        <h2>Books not on this device</h2>
        <button type="button" className="ac-missing-btn" onClick={() => setLater(true)}>
          Later
        </button>
      </div>
      <p className="ac-small ac-muted">
        These books were added on another device, and their files stay there. Re-upload a file to carry on with
        your highlights and chat, or remove the book from all your devices.
      </p>
      {error && (
        <p className="ac-error" role="alert">
          {error}
        </p>
      )}
      <ul className="ac-missing-list">
        {missing.map((e) => (
          <li key={e.id} className="ac-missing-item">
            <div>
              <strong>{e.name}</strong>
              <span className="ac-small ac-muted"> · {e.kind === "text" ? "Text" : e.kind.toUpperCase()}</span>
            </div>
            <div className="ac-missing-actions">
              <button
                type="button"
                className="ac-missing-btn ac-missing-btn--primary"
                disabled={busy === e.id}
                onClick={() => inputs.current[e.id]?.click()}
              >
                {busy === e.id ? "Working…" : "Re-upload"}
              </button>
              <input
                type="file"
                hidden
                accept=".pdf,.txt,.md,.docx,.pptx"
                ref={(el) => {
                  inputs.current[e.id] = el;
                }}
                onChange={(ev) => {
                  const file = ev.target.files?.[0];
                  ev.target.value = "";
                  if (file) void work(e.id, () => onReupload(e, file));
                }}
              />
              <button
                type="button"
                className="ac-missing-btn"
                disabled={busy === e.id}
                onClick={() => {
                  if (!window.confirm(`Remove “${e.name}” from all your devices? Your notes stay.`)) return;
                  void work(e.id, () => onRemove(e, Boolean(drop[e.id])));
                }}
              >
                Remove
              </button>
              <label className="ac-small ac-missing-check">
                <input
                  type="checkbox"
                  checked={Boolean(drop[e.id])}
                  onChange={(ev) => setDrop((d) => ({ ...d, [e.id]: ev.target.checked }))}
                />
                Also delete its highlights and chat
              </label>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
