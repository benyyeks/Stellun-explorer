// STELLUN Orbit Tracker: browser-only 3D globe (three.js via react-three-fiber).
// Loaded exclusively through React.lazy behind a client-only gate in
// src/routes/tracker.tsx; never import this module from an SSR path.
//
// Coordinates: satellite geodetic lat/lon/alt come from the Kepler+J2
// propagator in src/lib/satellite.ts and are mapped onto the globe with the
// standard equirectangular-texture transform, so markers line up with the
// Earth imagery. The globe is rendered in the ECEF frame (Earth-fixed), so
// no counter-rotation is needed.

import React, { Component, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import * as THREE from "three";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls, Stars, Line, Html, useTexture } from "@react-three/drei";
import { isTapGesture } from "@/lib/tap-gesture";
import { propagateSat, RE_EARTH, type TLE } from "@/lib/satellite";
import { DEG } from "@/lib/astronomy";
import { simNow, simNowMs } from "@/lib/sim-clock";

const EARTH_R = 2;
const KM_PER_UNIT = RE_EARTH / EARTH_R;

// Altitude compression for high-orbit regimes. MEO (20,200 km) and GEO
// (35,786 km) are so far beyond LEO that at true scale they'd sit well
// outside the default camera frame. The scale factor compresses the
// visual ring while telemetry continues to show true values.
let _altScale = 1;

function geoToScene(lat: number, lon: number, altKm: number): [number, number, number] {
  const r = EARTH_R + (altKm * _altScale) / KM_PER_UNIT;
  const phi = (90 - lat) * DEG;
  const theta = (lon + 180) * DEG;
  return [
    -r * Math.sin(phi) * Math.cos(theta),
    r * Math.cos(phi),
    r * Math.sin(phi) * Math.sin(theta),
  ];
}

// Soft round sprite for satellite points (avoids square gl.POINTS look).
function makeDotTexture(): THREE.Texture {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.4, "rgba(255,255,255,0.9)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function Earth() {
  const textures = useTexture([
    "/textures/earth-blue-marble.jpg",
    "/textures/earth-topology.png",
  ]) as THREE.Texture[];
  const dayMap = textures[0]!;
  const bumpMap = textures[1]!;
  useEffect(() => {
    dayMap.colorSpace = THREE.SRGBColorSpace;
    dayMap.anisotropy = 4;
    dayMap.needsUpdate = true;
  }, [dayMap]);
  return (
    <group>
      <mesh>
        <sphereGeometry args={[EARTH_R, 72, 72]} />
        <meshStandardMaterial
          map={dayMap}
          bumpMap={bumpMap}
          bumpScale={0.04}
          roughness={0.92}
          metalness={0.04}
        />
      </mesh>
      {/* Inner haze */}
      <mesh scale={1.012}>
        <sphereGeometry args={[EARTH_R, 48, 48]} />
        <meshBasicMaterial color="#7fa8d9" transparent opacity={0.06} depthWrite={false} />
      </mesh>
      {/* Outer atmosphere glow, rendered inside-out */}
      <mesh scale={1.07}>
        <sphereGeometry args={[EARTH_R, 48, 48]} />
        <meshBasicMaterial
          color="#3f6fb4"
          transparent
          opacity={0.16}
          side={THREE.BackSide}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>
    </group>
  );
}

type SatellitesProps = {
  tles: TLE[];
  color: string;
  selectedId: string | null;
  highlightIds: string[];
  onSelect: (tle: TLE | null) => void;
  altitudeScale: number;
  pointSize: number;
};

function Satellites({ tles, color, selectedId, highlightIds, onSelect, altitudeScale, pointSize }: SatellitesProps) {
  const geomRef = useRef<THREE.BufferGeometry>(null);
  const acc = useRef(1);
  const sprite = useMemo(() => makeDotTexture(), []);
  const positions = useMemo(() => new Float32Array(tles.length * 3), [tles]);

  // Seed positions in small RAF chunks so opening Starlink/active does not
  // freeze the main thread (that freeze is what often ends in Signal lost).
  useEffect(() => {
    _altScale = altitudeScale;
    let i = 0;
    let raf = 0;
    const CHUNK = 250;
    const step = () => {
      const now = simNow();
      const end = Math.min(i + CHUNK, tles.length);
      for (; i < end; i++) {
        const tle = tles[i];
        if (!tle) continue;
        try {
          const s = propagateSat(tle, now);
          const [x, y, z] = geoToScene(s.lat, s.lon, s.alt);
          positions[i * 3] = x;
          positions[i * 3 + 1] = y;
          positions[i * 3 + 2] = z;
        } catch {
          // Skip a bad element rather than killing the whole scene.
        }
      }
      const attr = geomRef.current?.getAttribute("position") as THREE.BufferAttribute | undefined;
      if (attr) attr.needsUpdate = true;
      if (i < tles.length) {
        raf = requestAnimationFrame(step);
      } else {
        geomRef.current?.computeBoundingSphere();
      }
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [tles, positions, altitudeScale]);

  // Live motion: hard cap how many objects we propagate per frame so phones
  // stay responsive with full catalogs (10k+). Cursor still walks the whole set.
  const cursor = useRef(0);
  useFrame(() => {
    const n = tles.length;
    if (!n) return;
    _altScale = altitudeScale;
    const now = simNow();
    // ~200–400 prop/frame keeps 60fps on mid phones; full catalog still animates.
    const batch = n <= 400 ? n : Math.min(400, Math.max(120, Math.ceil(n / 40)));
    for (let k = 0; k < batch; k++) {
      const i = (cursor.current + k) % n;
      const tle = tles[i];
      if (!tle) continue;
      try {
        const s = propagateSat(tle, now);
        const [x, y, z] = geoToScene(s.lat, s.lon, s.alt);
        positions[i * 3] = x;
        positions[i * 3 + 1] = y;
        positions[i * 3 + 2] = z;
      } catch {
        /* keep last position */
      }
    }
    cursor.current = (cursor.current + batch) % n;
    const attr = geomRef.current?.getAttribute("position") as THREE.BufferAttribute | undefined;
    if (attr) attr.needsUpdate = true;
    acc.current += 1;
    if (acc.current % 90 === 0) geomRef.current?.computeBoundingSphere();
  });

  return (
    <points
      onPointerUp={(e) => {
        e.stopPropagation();
        if (!isTapGesture()) return;
        const idx = e.index;
        onSelect(idx !== undefined ? (tles[idx] ?? null) : null);
      }}
    >
      <bufferGeometry ref={geomRef}>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial
        size={pointSize}
        sizeAttenuation
        map={sprite}
        color={selectedId ? color : color}
        transparent
        alphaTest={0.35}
        depthWrite={false}
        opacity={0.95}
      />
    </points>
  );
}

function SelectedSatellite({ tle, altitudeScale }: { tle: TLE; altitudeScale: number }) {
  const markerRef = useRef<THREE.Group>(null);
  const pulseRef = useRef<THREE.Mesh>(null);
  const headingRef = useRef<THREE.ArrowHelper | null>(null);
  const [orbitPts, setOrbitPts] = useState<[number, number, number][]>([]);
  const [trackPts, setTrackPts] = useState<[number, number, number][]>([]);
  const [orbitAnchor, setOrbitAnchor] = useState(() => simNowMs());

  // Sample one full revolution for the orbit path and its ground track,
  // re-sampled as simulated time advances so the path follows Earth's rotation.
  useEffect(() => {
    _altScale = altitudeScale;
    const n = 180;
    const orbit: [number, number, number][] = [];
    const track: [number, number, number][] = [];
    for (let k = 0; k <= n; k++) {
      const t = new Date(orbitAnchor + (k / n) * tle.periodMin * 60000);
      const s = propagateSat(tle, t);
      orbit.push(geoToScene(s.lat, s.lon, s.alt));
      track.push(geoToScene(s.lat, s.lon, 30));
    }
    setOrbitPts(orbit);
    setTrackPts(track);
  }, [tle, altitudeScale, orbitAnchor]);

  const arrow = useMemo(() => {
    const a = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(), 0.32, 0xffd489, 0.09, 0.06);
    headingRef.current = a;
    return a;
  }, []);

  const dir = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ clock, camera }) => {
    if (!markerRef.current) return;
    _altScale = altitudeScale;
    const nowMs = simNowMs();
    if (Math.abs(nowMs - orbitAnchor) > 60_000) setOrbitAnchor(nowMs);
    const s = propagateSat(tle, new Date(nowMs));
    const p = geoToScene(s.lat, s.lon, s.alt);
    markerRef.current.position.set(...p);
    // Heading vector: toward the position 60 s ahead.
    const a = propagateSat(tle, new Date(nowMs + 60_000));
    const q = geoToScene(a.lat, a.lon, a.alt);
    dir.set(q[0] - p[0], q[1] - p[1], q[2] - p[2]).normalize();
    headingRef.current?.setDirection(dir);
    // Pulsing beacon ring, always facing the camera.
    if (pulseRef.current) {
      const phase = (clock.getElapsedTime() % 1.8) / 1.8;
      pulseRef.current.scale.setScalar(1 + phase * 3.2);
      (pulseRef.current.material as THREE.MeshBasicMaterial).opacity = 0.85 * (1 - phase);
      pulseRef.current.quaternion.copy(camera.quaternion);
    }
  });

  return (
    <>
      {orbitPts.length > 1 && (
        <Line points={orbitPts} color="#f0b35e" lineWidth={1.5} transparent opacity={0.85} />
      )}
      {trackPts.length > 1 && (
        <Line points={trackPts} color="#f0b35e" lineWidth={1} transparent opacity={0.3} dashed dashSize={0.06} gapSize={0.05} />
      )}
      <group ref={markerRef}>
        <mesh>
          <sphereGeometry args={[0.05, 16, 16]} />
          <meshBasicMaterial color="#ffd489" />
        </mesh>
        <mesh ref={pulseRef}>
          <ringGeometry args={[0.055, 0.07, 32]} />
          <meshBasicMaterial color="#ffd489" transparent opacity={0.8} depthWrite={false} side={THREE.DoubleSide} />
        </mesh>
        <primitive object={arrow} />
        <Html center zIndexRange={[4, 0]} style={{ pointerEvents: "none" }}>
          <div className="scene-label">{tle.name}</div>
        </Html>
      </group>
    </>
  );
}

// Returns the camera to the default framing whenever resetKey changes.
function ResetView({ resetKey }: { resetKey: number }) {
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls) as unknown as { target: THREE.Vector3; update: () => void } | null;
  useEffect(() => {
    if (!resetKey) return;
    camera.position.set(0, 1.3, 5.8);
    controls?.target.set(0, 0, 0);
    controls?.update();
  }, [resetKey, camera, controls]);
  return null;
}

// Keeps the whole Earth in frame when the canvas aspect changes (portrait
// phones, fullscreen): pull the camera back when the viewport is narrow.
function FitCamera() {
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  useEffect(() => {
    const aspect = size.width / size.height;
    const dist = Math.max(5.8, 5.6 / Math.min(aspect, 1.4));
    const dir = camera.position.clone().normalize();
    camera.position.copy(dir.multiplyScalar(dist));
    camera.lookAt(0, 0, 0);
  }, [camera, size]);
  return null;
}
function ZoomCommand({ cmd }: { cmd: number }) {
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls) as { update?: () => void } | null;
  const last = useRef(0);
  useEffect(() => {
    if (!cmd || cmd === last.current) return;
    const factor = cmd > last.current ? 0.82 : 1.22;
    last.current = cmd;
    camera.position.multiplyScalar(factor);
    const len = camera.position.length();
    if (len < 1.25) camera.position.setLength(1.25);
    if (len > 60) camera.position.setLength(60);
    controls?.update?.();
  }, [cmd, camera, controls]);
  return null;
}
// Zooms out to the selected satellite and keeps it at the centre of the view.
// Deselecting brings the view back to the Earth.
function FocusSelected({ tle }: { tle: TLE | null }) {
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls) as unknown as { target: THREE.Vector3; update: () => void } | null;
  const lastId = useRef<string | null>(null);
  const earth = useMemo(() => new THREE.Vector3(0, 0, 0), []);
  useFrame(() => {
    if (!controls) return;
    if (!tle) {
      lastId.current = null;
      controls.target.lerp(earth, 0.08);
      controls.update();
      return;
    }
    let p: THREE.Vector3;
    try {
      const s = propagateSat(tle, simNow());
      const [x, y, z] = geoToScene(s.lat, s.lon, s.alt);
      p = new THREE.Vector3(x, y, z);
    } catch {
      return;
    }
    if (lastId.current !== tle.noradId) {
      lastId.current = tle.noradId;
      const away = camera.position.clone().sub(p);
      if (away.lengthSq() < 1e-6) away.set(0, 0, 1);
      away.setLength(9); // zoomed out far enough to see the satellite against the Earth
      camera.position.copy(p.clone().add(away));
    }
    controls.target.lerp(p, 0.15);
    controls.update();
  });
  return null;
}

export type TrackerGlobeProps = {
  tles: TLE[];
  color: string;
  selected: TLE | null;
  autoRotate: boolean;
  onSelect: (tle: TLE | null) => void;
  altitudeScale?: number;
  pointSize?: number;
  resetKey?: number;
  zoomCommand?: number;
  observer?: { lat: number; lon: number } | null;
  /** NORAD ids to highlight with orbit paths (compare mode). */
  highlightIds?: string[];
  /** When set, pull camera back to fit this altitude (km). */
  frameAltKm?: number | null;
};


// Pull the camera out so a given orbital altitude (km) stays in frame.
function FrameCamera({ altKm, altitudeScale, tick }: { altKm: number | null | undefined; altitudeScale: number; tick: number }) {
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls) as { target?: THREE.Vector3; update?: () => void } | null;
  useEffect(() => {
    if (altKm == null || !Number.isFinite(altKm)) return;
    _altScale = altitudeScale;
    const r = EARTH_R + (altKm * altitudeScale) / KM_PER_UNIT;
    const dist = Math.min(28, Math.max(3.2, r * 1.45 + 1.4));
    const dir = camera.position.clone().normalize();
    if (dir.lengthSq() < 1e-6) dir.set(0, 0.22, 1).normalize();
    camera.position.copy(dir.multiplyScalar(dist));
    camera.lookAt(0, 0, 0);
    controls?.update?.();
  }, [altKm, altitudeScale, tick, camera, controls]);
  return null;
}

/** Keeps a WebGL/scene crash inside the globe instead of the whole app (Signal lost). */
class GlobeErrorBoundary extends Component<
  { children: ReactNode; onRetry?: () => void },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(err: unknown) {
    console.error("[tracker-globe]", err);
  }

  render() {
    if (this.state.failed) {
      return (
        <div className="scene-boot" role="alert">
          <p className="ac-small">The 3D view paused after a graphics error.</p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              this.setState({ failed: false });
              this.props.onRetry?.();
            }}
          >
            Reload view
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}


export default function TrackerGlobe({
  tles,
  color,
  selected,
  autoRotate,
  onSelect,
  altitudeScale = 1,
  pointSize = 0.075,
  resetKey = 0,
  zoomCommand = 0,
  observer = null,
  highlightIds = [],
  frameAltKm = null,
}: TrackerGlobeProps) {
  const [canvasKey, setCanvasKey] = useState(0);

  return (
    <GlobeErrorBoundary onRetry={() => setCanvasKey((k) => k + 1)}>
    <Canvas
      key={canvasKey}
      camera={{ position: [0, 1.3, 5.8], fov: 42, near: 0.1, far: 200 }}
      // Cap pixel ratio on phones — full catalogs + dpr 2 exhausts GPU memory.
      dpr={[1, typeof window !== "undefined" && window.devicePixelRatio > 1.5 ? 1.5 : 2]}
      gl={{ antialias: true, preserveDrawingBuffer: false, powerPreference: "high-performance" }}
      onCreated={({ raycaster, gl }) => {
        raycaster.params.Points = { threshold: 0.05 };
        const el = gl.domElement;
        const onLost = (e: Event) => {
          e.preventDefault();
          console.warn("[tracker-globe] WebGL context lost — remounting canvas");
          setCanvasKey((k) => k + 1);
        };
        el.addEventListener("webglcontextlost", onLost, false);
      }}
      onPointerMissed={() => onSelect(null)}
    >
      <FitCamera />
      <FrameCamera altKm={frameAltKm} altitudeScale={altitudeScale} tick={resetKey} />
      <ResetView resetKey={resetKey} />
      <ZoomCommand cmd={zoomCommand} />
      <color attach="background" args={["#04060d"]} />
      <ambientLight intensity={0.55} />
      <directionalLight position={[6, 3, 8]} intensity={2.6} />
      <Stars radius={90} depth={50} count={4200} factor={3.2} saturation={0} fade speed={0.4} />
      <Suspense fallback={null}>
        <Earth />
      </Suspense>
      <Satellites
        tles={tles}
        color={color}
        selectedId={selected?.noradId ?? null}
        highlightIds={highlightIds}
        onSelect={onSelect}
        altitudeScale={altitudeScale}
        pointSize={pointSize}
      />
      {observer ? <ObserverPin lat={observer.lat} lon={observer.lon} /> : null}
      {(highlightIds.length
        ? tles.filter((t) => highlightIds.includes(t.noradId))
        : selected
          ? [selected]
          : []
      ).map((t) => (
        <SelectedSatellite key={t.noradId} tle={t} altitudeScale={altitudeScale} />
      ))}
      <FocusSelected tle={selected ?? null} />
      <OrbitControls
        makeDefault
        enablePan={false}
        minDistance={1.25}
        maxDistance={60}
        autoRotate={autoRotate}
        autoRotateSpeed={0.55}
        enableDamping
        dampingFactor={0.08}
      />
    </Canvas>
    </GlobeErrorBoundary>
  );
}

// Saved observer location, pinned on the Earth surface at the exact
// coordinates (stored to 4 decimals, about 11 m).
function ObserverPin({ lat, lon }: { lat: number; lon: number }) {
  const r = EARTH_R * 1.003;
  const phi = (90 - lat) * DEG;
  const theta = (lon + 180) * DEG;
  const pos: [number, number, number] = [
    -r * Math.sin(phi) * Math.cos(theta),
    r * Math.cos(phi),
    r * Math.sin(phi) * Math.sin(theta),
  ];
  return (
    <group position={pos}>
      <mesh>
        <sphereGeometry args={[0.035, 16, 16]} />
        <meshBasicMaterial color="#7fd1ff" />
      </mesh>
      <Html center zIndexRange={[3, 0]} style={{ pointerEvents: "none" }}>
        <div className="scene-label" style={{ transform: "translateY(-16px)" }}>You</div>
      </Html>
    </group>
  );
}
