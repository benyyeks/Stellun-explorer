// Tells a tap from a drag or a pinch, so moving or zooming the 3D view never picks an object.
const pressed = new Map<number, { x: number; y: number }>();
let moved = false;
let multi = false;

if (typeof window !== "undefined") {
  window.addEventListener("pointerdown", (e) => {
    if (pressed.size === 0) {
      moved = false;
      multi = false;
    }
    pressed.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pressed.size > 1) multi = true;
  }, { passive: true });
  window.addEventListener("pointermove", (e) => {
    const p = pressed.get(e.pointerId);
    if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 10) moved = true;
  }, { passive: true });
  const release = (e: PointerEvent) => {
    pressed.delete(e.pointerId);
  };
  window.addEventListener("pointerup", release, { passive: true });
  window.addEventListener("pointercancel", release, { passive: true });
}

/** True only for a single short press that did not move. Call this inside a pointer-up handler. */
export function isTapGesture(): boolean {
  return !moved && !multi;
}
