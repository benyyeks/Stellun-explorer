import { useEffect, useMemo, useState, type AnimationEvent } from "react";

/**
 * Dark-mode space background for Settings: twinkling stars, two slowly turning galaxies and comets.
 * Positions, directions and timing are random on every visit. Each comet takes a new random
 * direction on every pass. Motion stops for visitors who ask for reduced motion (see academy.css).
 */

type CometPath = { left: string; top: string; ang: string; dx: string; dy: string };

/** A random path: the comet's head leads, and its tail trails behind along the same line. */
function randomComet(): CometPath {
  const phi = Math.random() * Math.PI * 2; // direction of travel, any angle
  const c = Math.cos(phi);
  const s = Math.sin(phi);
  const jitter = (Math.random() - 0.5) * 40; // sideways offset, so paths differ
  const sx = -c * 45 - s * jitter; // start point, before the centre of the view
  const sy = -s * 45 + c * jitter;
  const angDeg = ((phi + Math.PI) * 180) / Math.PI; // the tail points back along the path
  return {
    left: `calc(50% + ${sx.toFixed(2)}vmax)`,
    top: `calc(50% + ${sy.toFixed(2)}vmax)`,
    ang: `${angDeg.toFixed(2)}deg`,
    dx: `${(c * 100).toFixed(2)}vmax`,
    dy: `${(s * 100).toFixed(2)}vmax`,
  };
}

function Comet({ delay, duration }: { delay: string; duration: string }) {
  const [path] = useState<CometPath>(randomComet);
  // Each new pass starts from a new point and in a new direction, while the comet is still invisible.
  const onIteration = (e: AnimationEvent<HTMLSpanElement>) => {
    const el = e.currentTarget;
    const p = randomComet();
    el.style.left = p.left;
    el.style.top = p.top;
    el.style.setProperty("--ang", p.ang);
    el.style.setProperty("--dx", p.dx);
    el.style.setProperty("--dy", p.dy);
  };
  return (
    <span
      className="sf-comet"
      onAnimationIteration={onIteration}
      style={{
        left: path.left,
        top: path.top,
        ["--ang" as string]: path.ang,
        ["--dx" as string]: path.dx,
        ["--dy" as string]: path.dy,
        animationDelay: delay,
        animationDuration: duration,
      }}
    />
  );
}

export function SpaceField({ stars = 150 }: { stars?: number }) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const field = useMemo(() => {
    const r = () => Math.random();
    return {
      stars: Array.from({ length: stars }, () => ({
        left: `${(r() * 100).toFixed(2)}%`,
        top: `${(r() * 100).toFixed(2)}%`,
        size: r() < 0.15 ? 2.6 : r() < 0.45 ? 1.8 : 1.2,
        delay: `${(r() * 6).toFixed(2)}s`,
        duration: `${(2.5 + r() * 3.5).toFixed(2)}s`,
      })),
      comets: [0, 1, 2].map(() => ({
        delay: `${(r() * 5).toFixed(2)}s`,
        duration: `${(9 + r() * 5).toFixed(2)}s`,
      })),
    };
  }, [stars]);

  if (!ready) return <div className="space-field" aria-hidden="true" />;

  return (
    <div className="space-field" aria-hidden="true">
      <span className="sf-galaxy sf-galaxy--navy" style={{ left: "-8%", top: "10%", width: "42vmax", height: "26vmax" }} />
      <span
        className="sf-galaxy sf-galaxy--amber"
        style={{ right: "-6%", bottom: "4%", width: "34vmax", height: "34vmax", animationDuration: "240s" }}
      />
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
          }}
        />
      ))}
      {field.comets.map((c, i) => (
        <Comet key={i} delay={c.delay} duration={c.duration} />
      ))}
    </div>
  );
}
