import { useEffect, useRef } from "react";

/**
 * Subtle dark-mode space backdrop (Settings test bed).
 * Canvas: sparse stars at different depths, gentle twinkle, one comet
 * at a time on a random path. Hidden in light mode / reduced motion via CSS.
 */

type Star = {
  x: number;
  y: number;
  r: number;
  base: number;
  phase: number;
  speed: number;
};

type Comet = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  len: number;
};

function isDarkMode(): boolean {
  if (typeof document === "undefined") return false;
  const t = document.documentElement.getAttribute("data-theme");
  if (t === "light") return false;
  if (t === "dark") return true;
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function seedStars(w: number, h: number, count: number): Star[] {
  const stars: Star[] = [];
  for (let i = 0; i < count; i++) {
    const depth = Math.random();
    // Far stars: smaller, dimmer. Near: slightly larger, a bit brighter.
    const r = depth < 0.7 ? 0.4 + Math.random() * 0.55 : 0.9 + Math.random() * 1.1;
    const base = depth < 0.7 ? 0.25 + Math.random() * 0.35 : 0.45 + Math.random() * 0.4;
    stars.push({
      x: Math.random() * w,
      y: Math.random() * h,
      r,
      base,
      phase: Math.random() * Math.PI * 2,
      speed: 0.15 + Math.random() * 0.45,
    });
  }
  return stars;
}

function spawnComet(w: number, h: number): Comet {
  const edge = Math.floor(Math.random() * 4);
  let x = 0;
  let y = 0;
  if (edge === 0) {
    x = Math.random() * w;
    y = -20;
  } else if (edge === 1) {
    x = w + 20;
    y = Math.random() * h;
  } else if (edge === 2) {
    x = Math.random() * w;
    y = h + 20;
  } else {
    x = -20;
    y = Math.random() * h;
  }
  // Aim roughly across the view with mild randomness
  const tx = w * (0.25 + Math.random() * 0.5);
  const ty = h * (0.25 + Math.random() * 0.5);
  const dx = tx - x;
  const dy = ty - y;
  const dist = Math.hypot(dx, dy) || 1;
  const speed = 2.2 + Math.random() * 1.6;
  return {
    x,
    y,
    vx: (dx / dist) * speed,
    vy: (dy / dist) * speed,
    life: 0,
    maxLife: 90 + Math.random() * 50,
    len: 55 + Math.random() * 45,
  };
}

export function SpaceField() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    let stars: Star[] = [];
    let comet: Comet | null = null;
    let nextCometAt = 0;
    let raf = 0;
    let running = true;
    let last = performance.now();
    let dpr = 1;
    let w = 0;
    let h = 0;

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // Density scales gently with area; stay sparse on large screens.
      const count = Math.round(Math.min(140, Math.max(55, (w * h) / 14000)));
      stars = seedStars(w, h, count);
      comet = null;
      nextCometAt = performance.now() + 4000 + Math.random() * 4000;
    };

    const draw = (now: number) => {
      if (!running) return;
      raf = requestAnimationFrame(draw);

      if (!isDarkMode()) {
        ctx.clearRect(0, 0, w, h);
        return;
      }

      const reduced = prefersReducedMotion();
      const dt = Math.min(32, now - last);
      last = now;

      // Deep space wash — quiet, not a competing gradient show
      const g = ctx.createRadialGradient(w * 0.5, h * 0.15, 0, w * 0.5, h * 0.5, Math.max(w, h) * 0.85);
      g.addColorStop(0, "#12161f");
      g.addColorStop(0.55, "#0c0e14");
      g.addColorStop(1, "#08090d");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);

      // Soft nebula (static-ish, very low opacity)
      const n1 = ctx.createRadialGradient(w * 0.18, h * 0.35, 0, w * 0.18, h * 0.35, Math.min(w, h) * 0.45);
      n1.addColorStop(0, "rgba(35, 55, 95, 0.22)");
      n1.addColorStop(1, "rgba(35, 55, 95, 0)");
      ctx.fillStyle = n1;
      ctx.fillRect(0, 0, w, h);

      const n2 = ctx.createRadialGradient(w * 0.82, h * 0.75, 0, w * 0.82, h * 0.75, Math.min(w, h) * 0.4);
      n2.addColorStop(0, "rgba(90, 70, 50, 0.12)");
      n2.addColorStop(1, "rgba(90, 70, 50, 0)");
      ctx.fillStyle = n2;
      ctx.fillRect(0, 0, w, h);

      // Stars
      for (const s of stars) {
        let a = s.base;
        if (!reduced) {
          s.phase += s.speed * (dt / 1000);
          a = s.base * (0.55 + 0.45 * (0.5 + 0.5 * Math.sin(s.phase)));
        }
        ctx.beginPath();
        ctx.fillStyle = `rgba(255, 246, 230, ${a.toFixed(3)})`;
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // One comet at a time
      if (!reduced) {
        if (!comet && now >= nextCometAt) {
          comet = spawnComet(w, h);
        }
        if (comet) {
          comet.x += comet.vx * (dt / 16);
          comet.y += comet.vy * (dt / 16);
          comet.life += dt / 16;

          const t = comet.life / comet.maxLife;
          const opacity = t < 0.12 ? t / 0.12 : t > 0.75 ? Math.max(0, 1 - (t - 0.75) / 0.25) : 1;

          const speed = Math.hypot(comet.vx, comet.vy) || 1;
          const ux = comet.vx / speed;
          const uy = comet.vy / speed;
          const tx = comet.x - ux * comet.len;
          const ty = comet.y - uy * comet.len;

          const streak = ctx.createLinearGradient(comet.x, comet.y, tx, ty);
          streak.addColorStop(0, `rgba(255, 248, 235, ${0.9 * opacity})`);
          streak.addColorStop(0.35, `rgba(221, 160, 95, ${0.35 * opacity})`);
          streak.addColorStop(1, "rgba(221, 160, 95, 0)");
          ctx.strokeStyle = streak;
          ctx.lineWidth = 1.5;
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(comet.x, comet.y);
          ctx.lineTo(tx, ty);
          ctx.stroke();

          ctx.beginPath();
          ctx.fillStyle = `rgba(255, 250, 240, ${0.95 * opacity})`;
          ctx.arc(comet.x, comet.y, 1.6, 0, Math.PI * 2);
          ctx.fill();

          const off =
            comet.x < -80 ||
            comet.x > w + 80 ||
            comet.y < -80 ||
            comet.y > h + 80 ||
            comet.life >= comet.maxLife;
          if (off) {
            comet = null;
            // Gap of ~12–22s between comets so the sky stays calm
            nextCometAt = now + 12000 + Math.random() * 10000;
          }
        }
      }
    };

    resize();
    last = performance.now();
    raf = requestAnimationFrame(draw);

    const onResize = () => resize();
    window.addEventListener("resize", onResize);
    // Theme toggles update data-theme on <html>
    const mo = new MutationObserver(() => {
      /* next frame picks up isDarkMode() */
    });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

    return () => {
      running = false;
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      mo.disconnect();
    };
  }, []);

  return (
    <div className="space-field" aria-hidden="true">
      <canvas ref={canvasRef} className="space-field-canvas" />
    </div>
  );
}
