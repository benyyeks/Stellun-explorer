import { useEffect, useMemo, useState } from "react";

// Dark-mode space background: slow twinkling stars, two drifting galaxies and occasional comets.
// Positions are random per visit, so the sky is never the same twice. Stops for reduced motion.
export function SpaceField({ stars = 150 }: { stars?: number }) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const field = useMemo(() => {
    const r = () => Math.random();
    return {
      stars: Array.from({ length: stars }, () => ({
        left: `${(r() * 100).toFixed(2)}%`,
        top: `${(r() * 100).toFixed(2)}%`,
        size: r() < 0.12 ? 2.4 : r() < 0.4 ? 1.6 : 1,
        delay: `${(r() * 6).toFixed(2)}s`,
        duration: `${(3 + r() * 5).toFixed(2)}s`,
        peak: (0.5 + r() * 0.5).toFixed(2),
      })),
      comets: [
        { top: `${(6 + r() * 14).toFixed(1)}%`, left: "92%", delay: `${(2 + r() * 4).toFixed(1)}s`, duration: "11s" },
        { top: `${(30 + r() * 20).toFixed(1)}%`, left: "88%", delay: `${(9 + r() * 5).toFixed(1)}s`, duration: "17s" },
      ],
    };
  }, [stars]);

  if (!ready) return <div className="space-field" aria-hidden="true" />;

  return (
    <div className="space-field" aria-hidden="true">
      <span className="sf-galaxy sf-galaxy--navy" style={{ left: "-8%", top: "10%", width: "42vmax", height: "26vmax" }} />
      <span className="sf-galaxy sf-galaxy--amber" style={{ right: "-6%", bottom: "4%", width: "34vmax", height: "34vmax", animationDuration: "240s" }} />
      {field.stars.map((st, i) => (
        <span
          key={i}
          className="sf-star"
          style={{
            left: st.left,
            top: st.top,
            width: st.size,
            height: st.size,
            animationDelay: st.delay,
            animationDuration: st.duration,
            ["--peak" as string]: st.peak,
          }}
        />
      ))}
      {field.comets.map((c, i) => (
        <span key={i} className="sf-comet" style={{ top: c.top, left: c.left, animationDelay: c.delay, animationDuration: c.duration }} />
      ))}
    </div>
  );
}
