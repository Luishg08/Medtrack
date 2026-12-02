import { ContactShadows, Environment, Html, Lightformer, OrbitControls } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { engine, tick } from "../engine";
import { componentById, IO_GROUPS } from "../inventory";
import { BIN, FEED, GATES_X, REVIEW } from "../layout";
import { packageFor } from "../sim/simulation";
import { useMedtrack } from "../store";
import { TraceabilityDisplay, OrderTerminal } from "./parts/devices";
import {
  Buzzer,
  Esp32,
  Leds,
  PowerSupplies,
  Protoboard,
  Resistors,
} from "./parts/electronics";
import { Base, Belt, Exits, Frame, Motor, ReviewBox, Servos } from "./parts/mechanics";
import { Packages } from "./parts/packages";
import { Dht11, HcSr04, IrSensors, Rc522 } from "./parts/sensors";
import { Wires } from "./parts/wires";

const HOME = { pos: new THREE.Vector3(4.5, 10.5, 15.5), target: new THREE.Vector3(-0.4, 1.0, 0.9) };
const HOME_DIR = new THREE.Vector3().subVectors(HOME.pos, HOME.target).normalize();

// Find the camera distance (along the home direction) that keeps the whole
// model inside the viewport for the current aspect ratio. Without this the
// conveyor is cropped at both ends whenever the 3D column is taller than wide.
function fitView(camera: THREE.PerspectiveCamera, box: THREE.Box3) {
  const center = box.getCenter(new THREE.Vector3());
  const corners: THREE.Vector3[] = [];
  for (const x of [box.min.x, box.max.x])
    for (const y of [box.min.y, box.max.y])
      for (const z of [box.min.z, box.max.z]) corners.push(new THREE.Vector3(x, y, z));

  const probe = camera.clone();
  const place = (distance: number) => {
    probe.position.copy(center).addScaledVector(HOME_DIR, distance);
    probe.lookAt(center);
    probe.updateMatrixWorld();
    probe.updateProjectionMatrix();
  };
  const fits = (distance: number) => {
    place(distance);
    return corners.every((corner) => {
      const p = corner.clone().project(probe);
      return Math.abs(p.x) <= 0.94 && Math.abs(p.y) <= 0.94;
    });
  };

  let lo = 4;
  let hi = 120;
  if (!fits(hi)) return { pos: center.clone().addScaledVector(HOME_DIR, hi), target: center };
  for (let i = 0; i < 36; i += 1) {
    const mid = (lo + hi) / 2;
    if (fits(mid)) hi = mid;
    else lo = mid;
  }
  return { pos: center.clone().addScaledVector(HOME_DIR, hi), target: center };
}

function Stepper({ onReady }: { onReady: () => void }) {
  const frames = useRef(0);
  useFrame((_, delta) => {
    tick(Math.min(delta, 0.05));
    if (frames.current++ === 2) onReady();
  });
  return null;
}

function PartHighlight({
  id,
  color,
  compact,
  tag,
}: {
  id: string;
  color: string;
  compact?: boolean;
  tag?: string;
}) {
  const scene = useThree((s) => s.scene);
  const select = useMedtrack((s) => s.select);
  const box = useMemo(() => new THREE.Box3(), []);
  const helper = useMemo(() => {
    const h = new THREE.Box3Helper(box, new THREE.Color(color));
    const m = h.material as THREE.LineBasicMaterial;
    m.depthTest = false;
    m.transparent = true;
    m.opacity = 0.95;
    h.renderOrder = 10;
    return h;
  }, [box, color]);
  const label = useRef<THREE.Group>(null);

  useFrame(() => {
    const o = scene.getObjectByName(`sel:${id}`);
    if (!o) {
      helper.visible = false;
      return;
    }
    helper.visible = true;
    box.setFromObject(o);
    box.expandByScalar(0.05);
    if (label.current) {
      label.current.position.set(
        (box.min.x + box.max.x) / 2,
        box.max.y + (compact ? 0.12 : 0.16),
        (box.min.z + box.max.z) / 2,
      );
    }
  });

  const info = componentById(id);
  if (!info) return null;

  return (
    <>
      <primitive object={helper} />
      <group ref={label}>
        <Html center zIndexRange={[20, 0]} style={{ pointerEvents: compact ? "auto" : "none" }}>
          {compact ? (
            <button
              onClick={(e) => {
                e.stopPropagation();
                select(id, true);
              }}
              style={{ borderColor: color }}
              className="interactive-row flex items-center gap-1.5 whitespace-nowrap rounded-full border bg-background/92 px-2.5 py-1 font-mono text-[0.68rem] font-semibold text-foreground shadow-lg backdrop-blur-md"
            >
              <span
                className="size-2 rounded-full"
                style={{ backgroundColor: color, boxShadow: `0 0 8px ${color}` }}
              />
              {tag && (
                <span className="opacity-75" style={{ color }}>
                  {tag} ·
                </span>
              )}
              <span>{info.name}</span>
            </button>
          ) : (
            <div className="scene-label">
              <p className="font-display text-sm font-semibold tracking-wide text-accent">
                {info.name}
              </p>
              <p className="mt-1 text-xs leading-snug text-muted-foreground">{info.description}</p>
            </div>
          )}
        </Html>
      </group>
    </>
  );
}

function Highlight() {
  const selected = useMedtrack((s) => s.selected);
  const ioFilter = useMedtrack((s) => s.ioFilter);

  if (ioFilter) {
    const group = IO_GROUPS[ioFilter];
    const tag = ioFilter === "entradas" ? "IN" : "OUT";
    return (
      <>
        {group.ids.map((id) => (
          <PartHighlight key={id} id={id} color={group.color} compact tag={tag} />
        ))}
      </>
    );
  }

  if (!selected) return null;
  return <PartHighlight id={selected} color="#14c990" />;
}

function CameraRig() {
  const controls = useRef<OrbitControlsImpl>(null);
  const camera = useThree((s) => s.camera);
  const scene = useThree((s) => s.scene);
  const size = useThree((s) => s.size);
  const focus = useMedtrack((s) => s.focus);
  const resetN = useMedtrack((s) => s.resetViewN);
  const home = useRef({ pos: HOME.pos.clone(), target: HOME.target.clone() });
  const touched = useRef(false);
  const anim = useRef<{
    p0: THREE.Vector3;
    t0: THREE.Vector3;
    p1: THREE.Vector3;
    t1: THREE.Vector3;
    k: number;
  } | null>(null);

  const go = (p1: THREE.Vector3, t1: THREE.Vector3) => {
    if (!controls.current) return;
    anim.current = {
      p0: camera.position.clone(),
      t0: controls.current.target.clone(),
      p1,
      t1,
      k: 0,
    };
  };

  const computeHome = () => {
    const model = scene.getObjectByName("model");
    if (!model) return;
    const box = new THREE.Box3().setFromObject(model);
    if (box.isEmpty()) return;
    home.current = fitView(camera as THREE.PerspectiveCamera, box);
  };

  useEffect(() => {
    const c = controls.current;
    if (!c) return;
    const onStart = () => {
      touched.current = true;
    };
    c.addEventListener("start", onStart);
    return () => c.removeEventListener("start", onStart);
  }, []);

  // Recompute the framing whenever the canvas aspect changes. Once the user has
  // moved the camera we leave their view alone until they press "reset".
  useEffect(() => {
    computeHome();
    if (!touched.current) go(home.current.pos.clone(), home.current.target.clone());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size.width, size.height]);

  useEffect(() => {
    if (!focus) return;
    const o = scene.getObjectByName(`sel:${focus.id}`);
    if (!o || !controls.current) return;
    const b = new THREE.Box3().setFromObject(o);
    const c = b.getCenter(new THREE.Vector3());
    const size = b.getSize(new THREE.Vector3()).length();
    const dist = THREE.MathUtils.clamp(size * 1.6, 2.6, 22);
    const dir = new THREE.Vector3(0.25, 0.55, 1).normalize();
    go(c.clone().addScaledVector(dir, dist), c);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus]);

  useEffect(() => {
    if (resetN > 0) {
      touched.current = false;
      computeHome();
      go(home.current.pos.clone(), home.current.target.clone());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetN]);

  useFrame((_, delta) => {
    const a = anim.current;
    if (!a || !controls.current) return;
    a.k = Math.min(1, a.k + Math.min(delta, 0.05) / 0.9);
    const e = 1 - Math.pow(1 - a.k, 3);
    camera.position.lerpVectors(a.p0, a.p1, e);
    controls.current.target.lerpVectors(a.t0, a.t1, e);
    controls.current.update();
    if (a.k >= 1) anim.current = null;
  });

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      target={HOME.target.toArray()}
      enableDamping
      dampingFactor={0.08}
      minDistance={1.5}
      maxDistance={140}
      maxPolarAngle={Math.PI * 0.49}
    />
  );
}

function SimBadges() {
  const snap = useMedtrack((s) => s.snapshot);
  const mode = useMedtrack((s) => s.mode);
  const liveTag = useMedtrack((s) => s.liveState.currentPackage?.tag);
  if (snap.status === "idle") return null;
  const pkg = packageFor(snap.pkgIndex);
  const tagText = mode === "live" ? (engine.live.tag ?? liveTag ?? "--") : pkg.uid;
  const reading = snap.stages.rfid === "active" && snap.rfidSeen;
  const measuringTemp = snap.stages.temperatura === "active" && snap.temp !== null;
  const ir1Active = snap.ir[0] > 0.25;
  const ir2Active = snap.ir[1] > 0.25;
  const reviewActive =
    snap.countdown > 0 || snap.buzzer > 0.25 || (snap.validation !== null && !snap.validation.ok);
  return (
    <>
      {reading && (
        <Html
          position={[FEED.x, 3.65, FEED.z]}
          center
          zIndexRange={[15, 0]}
          style={{ pointerEvents: "none" }}
        >
          <div className="scene-badge">RFID · {tagText}</div>
        </Html>
      )}
      {measuringTemp && (
        <Html
          position={[FEED.x, 2.5, FEED.z + 0.85]}
          center
          zIndexRange={[15, 0]}
          style={{ pointerEvents: "none" }}
        >
          <div className="scene-badge">{snap.temp} °C · DHT11</div>
        </Html>
      )}
      {ir1Active && (
        <Html
          position={[GATES_X[0], 1.45, (BIN.zMin + BIN.zMax) / 2]}
          center
          zIndexRange={[15, 0]}
          style={{ pointerEvents: "none" }}
        >
          <div className="scene-badge">IR HAB. 01 · CONFIRMADO</div>
        </Html>
      )}
      {ir2Active && (
        <Html
          position={[GATES_X[1], 1.45, (BIN.zMin + BIN.zMax) / 2]}
          center
          zIndexRange={[15, 0]}
          style={{ pointerEvents: "none" }}
        >
          <div className="scene-badge">IR HAB. 02 · CONFIRMADO</div>
        </Html>
      )}
      {reviewActive && (
        <Html
          position={[REVIEW.x, 1.55, REVIEW.z]}
          center
          zIndexRange={[15, 0]}
          style={{ pointerEvents: "none" }}
        >
          <div className="scene-badge-alert">
            {snap.buzzer > 0.25
              ? "BUZZER ACTIVO · REVISIÓN"
              : snap.countdown > 0
                ? `CUENTA REGRESIVA · ${Math.ceil(snap.countdown)}s`
                : "RECHAZO · REVISIÓN"}
          </div>
        </Html>
      )}
    </>
  );
}

export default function Scene() {
  const select = useMedtrack((s) => s.select);
  const [ready, setReady] = useState(false);
  return (
    <div className="absolute inset-0" data-scene-ready={ready ? "true" : undefined}>
      <Canvas
        shadows
        dpr={[1, 2]}
        camera={{ position: HOME.pos.toArray(), fov: 38, near: 0.1, far: 200 }}
        gl={{
          antialias: true,
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.05,
        }}
        onPointerMissed={() => select(null)}
      >
        <color attach="background" args={["#0A0D14"]} />
        <fog attach="fog" args={["#0A0D14", 36, 76]} />
        <hemisphereLight args={["#d6f5ec", "#142029", 0.65]} />
        <directionalLight
          position={[8, 16, 10]}
          intensity={2.2}
          castShadow
          shadow-mapSize={[2048, 2048]}
          shadow-camera-left={-12}
          shadow-camera-right={12}
          shadow-camera-top={10}
          shadow-camera-bottom={-10}
          shadow-bias={-0.0004}
        />
        <directionalLight position={[-10, 6, -8]} intensity={0.6} color="#7fc4ff" />
        <Environment resolution={256}>
          <Lightformer
            intensity={2}
            position={[0, 8, 0]}
            rotation-x={Math.PI / 2}
            scale={[14, 14, 1]}
          />
          <Lightformer
            intensity={1.2}
            color="#8cd6ff"
            position={[-8, 2, 0]}
            rotation-y={Math.PI / 2}
            scale={[20, 2, 1]}
          />
          <Lightformer
            intensity={0.8}
            color="#ffffff"
            position={[8, 3, 6]}
            rotation-y={-Math.PI / 3}
            scale={[10, 3, 1]}
          />
        </Environment>

        <Stepper onReady={() => setReady(true)} />
        <group name="model">
          <Base />
          <Frame />
          <Exits />
          <Belt />
          <Motor />
          <Servos />
          <ReviewBox />
          <Rc522 />
          <HcSr04 />
          <IrSensors />
          <Dht11 />
          <Protoboard />
          <Esp32 />
          <Leds />
          <Resistors />
          <Buzzer />
          <PowerSupplies />
          <TraceabilityDisplay />
          <OrderTerminal />
          <Wires />
          <Packages />
        </group>
        <ContactShadows position={[0, -0.185, 0.8]} scale={26} opacity={0.5} blur={2.5} far={4} />
        <Highlight />
        <SimBadges />
        <CameraRig />
      </Canvas>
    </div>
  );
}
