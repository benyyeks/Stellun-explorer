import { useEffect, useRef, useState } from "react";

/**
 * Word (.docx) / PowerPoint (.pptx) preview for Academy.
 *
 * Libraries load at runtime from a CDN (not from node_modules), so the
 * Cloudflare build does not need docx-preview or pptx-preview installed.
 * Bare package names must never appear in this file — Rolldown resolves them
 * at build time and the frozen lockfile does not include those packages.
 */
async function importFromCdn(url: string): Promise<Record<string, unknown>> {
  // Variable + @vite-ignore keeps the bundler from trying to resolve a package name.
  return import(/* @vite-ignore */ url) as Promise<Record<string, unknown>>;
}

const DOCX_CDN = "https://esm.sh/docx-preview@0.4.1";
const PPTX_CDN = "https://esm.sh/pptx-preview@1.0.7";

export function OfficeView({
  kind,
  buffer,
}: {
  kind: "docx" | "pptx";
  buffer: ArrayBuffer;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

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

  return (
    <div className="ac-office" aria-busy={status === "loading"}>
      {status === "loading" && (
        <p className="ac-small ac-muted">Preparing the document…</p>
      )}
      {status === "error" && (
        <p className="ac-error" role="alert">
          This file could not be displayed. Stellun can still use its text for
          the study assistant.
        </p>
      )}
      <div ref={hostRef} className="ac-office-host" />
    </div>
  );
}
