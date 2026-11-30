import { useEffect, useRef, useState } from "react";

/**
 * Renders Word (.docx) or PowerPoint (.pptx) in the browser.
 * Loads preview libraries from a CDN at runtime so the production
 * install does not need extra npm packages (keeps bun.lock stable).
 */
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
          // @vite-ignore — resolved at runtime, not bundled
          const { renderAsync } = await import(
            /* @vite-ignore */ "https://esm.sh/docx-preview@0.4.1"
          );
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
          // @vite-ignore — resolved at runtime, not bundled
          const { init } = await import(
            /* @vite-ignore */ "https://esm.sh/pptx-preview@1.0.7"
          );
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
