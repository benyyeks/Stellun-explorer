import { useEffect, useRef, useState } from "react";
import { noteLocalWrite } from "@/lib/academy-sync";

/**
 * Word (.docx) / PowerPoint (.pptx) preview for Academy.
 *
 * Libraries load at runtime from a CDN (not from node_modules), so the Cloudflare build does not
 * need docx-preview or pptx-preview installed. Bare package names must never appear in this file.
 *
 * Highlights are saved as the passage text, so they show again on any device the book is opened
 * on. A passage is matched across the page's text, so it can span lines and formatting runs.
 */
async function importFromCdn(url: string): Promise<Record<string, unknown>> {
  // Variable + @vite-ignore keeps the bundler from trying to resolve a package name.
  return import(/* @vite-ignore */ url) as Promise<Record<string, unknown>>;
}

const DOCX_CDN = "https://esm.sh/docx-preview@0.4.1";
const PPTX_CDN = "https://esm.sh/pptx-preview@1.0.7";

export type OfficeHighlight = { id: string; text: string; createdAt: number };

const officeKey = (bookId: string) => `stellun:office-highlights:v1:${bookId}`;
const MARK_ATTR = "data-office-hl";

function readOfficeHighlights(bookId: string): OfficeHighlight[] {
  if (!bookId) return [];
  try {
    const raw = window.localStorage.getItem(officeKey(bookId));
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(list)
      ? (list as OfficeHighlight[]).filter((h) => h && typeof h.text === "string" && h.text.length > 0)
      : [];
  } catch {
    return [];
  }
}

function writeOfficeHighlights(bookId: string, list: OfficeHighlight[]): void {
  try {
    window.localStorage.setItem(officeKey(bookId), JSON.stringify(list));
    noteLocalWrite(officeKey(bookId));
  } catch {
    /* storage blocked: the highlight stays for this visit only */
  }
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Removes the highlights we added, so the page can be marked again. */
function clearMarks(root: HTMLElement): void {
  root.querySelectorAll(`mark[${MARK_ATTR}]`).forEach((m) => {
    const parent = m.parentNode;
    if (!parent) return;
    while (m.firstChild) parent.insertBefore(m.firstChild, m);
    parent.removeChild(m);
  });
  root.normalize();
}

/** Marks the first occurrence of each saved passage. */
function paintMarks(root: HTMLElement, list: OfficeHighlight[]): void {
  clearMarks(root);
  for (const h of list) {
    const words = h.text.trim().split(/\s+/).filter(Boolean).map(escapeRe);
    if (words.length === 0) continue;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes: Text[] = [];
    const starts: number[] = [];
    let full = "";
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const t = n as Text;
      if (!t.data) continue;
      starts.push(full.length);
      nodes.push(t);
      full += t.data;
    }
    const match = new RegExp(words.join("\\s+")).exec(full);
    if (!match) continue;
    const matched = match[0] ?? "";
    const from = match.index;
    const to = from + matched.length;
    const segs: { node: Text; a: number; b: number }[] = [];
    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i];
      if (!node) continue;
      const s = starts[i] ?? 0;
      const e = s + node.data.length;
      if (e <= from || s >= to) continue;
      segs.push({ node, a: Math.max(from, s) - s, b: Math.min(to, e) - s });
    }
    for (const seg of segs) {
      let target: Text = seg.node;
      if (seg.a > 0) target = target.splitText(seg.a);
      const len = seg.b - seg.a;
      if (len < target.data.length) target.splitText(len);
      const mark = document.createElement("mark");
      mark.setAttribute(MARK_ATTR, h.id);
      mark.className = "ac-office-mark";
      target.parentNode?.insertBefore(mark, target);
      mark.appendChild(target);
    }
  }
}

export function OfficeView({
  kind,
  buffer,
  bookId,
}: {
  kind: "docx" | "pptx";
  buffer: ArrayBuffer;
  bookId: string;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [list, setList] = useState<OfficeHighlight[]>([]);
  const [pending, setPending] = useState("");

  useEffect(() => {
    setList(readOfficeHighlights(bookId));
  }, [bookId]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let cancelled = false;
    setStatus("loading");
    host.innerHTML = "";

    (async () => {
      try {
        if (kind === "docx") {
          const mod = await importFromCdn(DOCX_CDN);
          const renderAsync = mod.renderAsync as (
            data: Blob,
            body: HTMLElement,
            style: HTMLElement,
            opts: Record<string, unknown>,
          ) => Promise<void>;
          const styles = document.createElement("div");
          const body = document.createElement("div");
          host.append(styles, body);
          await renderAsync(new Blob([buffer]), body, styles, {
            inWrapper: true,
            breakPages: true,
            ignoreWidth: false,
            ignoreHeight: false,
            renderHeaders: true,
            renderFooters: true,
            useBase64URL: true,
          });
        } else {
          const mod = await importFromCdn(PPTX_CDN);
          const init = mod.init as (
            el: HTMLElement,
            opts: { width: number; height: number; mode: string },
          ) => { preview: (buf: ArrayBuffer) => Promise<void> };
          const width = Math.max(320, Math.min(host.clientWidth || 960, 1280));
          const previewer = init(host, {
            width,
            height: Math.round((width * 9) / 16),
            mode: "list",
          });
          await previewer.preview(buffer);
        }
        if (!cancelled) setStatus("ready");
      } catch {
        if (!cancelled) setStatus("error");
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [kind, buffer]);

  // Mark the saved passages once the document is drawn, and again when the list changes.
  useEffect(() => {
    if (status !== "ready" || !hostRef.current) return;
    paintMarks(hostRef.current, list);
  }, [status, list]);

  const captureSelection = () => {
    window.setTimeout(() => {
      const host = hostRef.current;
      const sel = window.getSelection();
      if (!host || !sel || sel.isCollapsed || sel.rangeCount === 0) return;
      if (!host.contains(sel.anchorNode) || !host.contains(sel.focusNode)) return;
      const text = sel.toString().replace(/\s+/g, " ").trim();
      if (text.length >= 3) setPending(text.slice(0, 600));
    }, 120);
  };

  const addHighlight = () => {
    if (!pending || !bookId) return;
    const next = [
      { id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`, text: pending, createdAt: Date.now() },
      ...list,
    ].slice(0, 300);
    writeOfficeHighlights(bookId, next);
    setList(next);
    setPending("");
    window.getSelection()?.removeAllRanges();
  };

  const removeHighlight = (id: string) => {
    const next = list.filter((h) => h.id !== id);
    writeOfficeHighlights(bookId, next);
    setList(next);
  };

  const canHighlight = status === "ready" && bookId.length > 0;

  return (
    <div
      className="ac-office"
      aria-busy={status === "loading"}
      onMouseUp={captureSelection}
      onTouchEnd={captureSelection}
      onKeyUp={captureSelection}
    >
      {status === "loading" && <p className="ac-small ac-muted">Preparing the document…</p>}
      {status === "error" && (
        <p className="ac-error" role="alert">
          This file could not be displayed. Stellun can still use its text for the study assistant.
        </p>
      )}
      <div ref={hostRef} className="ac-office-host" />

      {canHighlight && (
        <details className="ac-office-hls" open={list.length > 0 && list.length <= 3}>
          <summary>Highlights ({list.length})</summary>
          {list.length === 0 ? (
            <p className="ac-small ac-muted">Select words in the document, then tap Highlight.</p>
          ) : (
            <ul>
              {list.map((h) => (
                <li key={h.id}>
                  <span className="ac-small">“{h.text.length > 180 ? `${h.text.slice(0, 180)}…` : h.text}”</span>
                  <button type="button" className="ac-office-remove" onClick={() => removeHighlight(h.id)}>
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
        </details>
      )}

      {canHighlight && pending && (
        <div className="ac-office-bar" role="status">
          <span className="ac-small">“{pending.length > 40 ? `${pending.slice(0, 40)}…` : pending}”</span>
          <button type="button" onClick={addHighlight}>
            Highlight
          </button>
          <button type="button" onClick={() => setPending("")}>
            Cancel
          </button>
        </div>
      )}
    </div>
  );
}
