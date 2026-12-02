import { useFrame } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { engine } from "../../engine";
import { BB } from "../../layout";
import {
  BATTERY,
  BUZZER,
  DIVIDER,
  ESP_CENTER,
  ESP_COL0,
  ESP_PINS,
  LEDS,
  RAIL,
  ROW,
  SUPPLY5V,
  colX,
  tyZ,
} from "../anchors";
import { Box, Cyl, M, Part } from "../common";
import {
  antennaTraceTexture,
  breadboardTexture,
  pcbTexture,
  resistorBandsTexture,
  shieldTexture,
} from "../textures";

/** Instanced gold pins: positions are pin centers; all pins share a size. */
function Pins({ points, size }: { points: THREE.Vector3[]; size: [number, number, number] }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    points.forEach((p, i) => {
      m.makeTranslation(p.x, p.y, p.z);
      ref.current!.setMatrixAt(i, m);
    });
    ref.current!.instanceMatrix.needsUpdate = true;
    ref.current!.computeBoundingSphere();
  }, [points]);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, points.length]} material={M.gold}>
      <boxGeometry args={size} />
    </instancedMesh>
  );
}

export function Protoboard() {
  const mats = useMemo(() => {
    const top = new THREE.MeshStandardMaterial({ map: breadboardTexture(), roughness: 0.7 });
    return [M.whitePlastic, M.whitePlastic, top, M.whitePlastic, M.whitePlastic, M.whitePlastic];
  }, []);
  return (
    <Part id="protoboard" group="electronica">
      <mesh position={[BB.x, BB.h / 2, BB.z]} material={mats} castShadow receiveShadow>
        <boxGeometry args={[BB.lx, BB.h, BB.lz]} />
      </mesh>
    </Part>
  );
}

export function Esp32() {
  const pcbY = BB.h + 0.27;
  const pins = useMemo(() => {
    const out: THREE.Vector3[] = [];
    for (const ty of [ROW.B, ROW.I]) {
      for (let i = 0; i < ESP_PINS; i++)
        out.push(new THREE.Vector3(colX(ESP_COL0 + i), BB.h + 0.16, tyZ(ty)));
    }
    return out;
  }, []);
  const shieldMats = useMemo(() => {
    const top = new THREE.MeshStandardMaterial({
      map: shieldTexture(),
      metalness: 0.7,
      roughness: 0.35,
    });
    return [M.steel, M.steel, top, M.steel, M.steel, M.steel];
  }, []);
  const antMat = useMemo(
    () => new THREE.MeshStandardMaterial({ map: antennaTraceTexture(), roughness: 0.5 }),
    [],
  );
  const cx = ESP_CENTER.x;
  const cz = ESP_CENTER.z;
  const rowB = tyZ(ROW.B) - cz;
  const rowI = tyZ(ROW.I) - cz;
  return (
    <Part id="esp32" group="electronica">
      <Pins points={pins} size={[0.022, 0.34, 0.022]} />
      <group position={[cx, 0, cz]}>
        {/* header strips */}
        {[rowB, rowI].map((z) => (
          <Box
            key={z}
            size={[1.02, 0.08, 0.07]}
            position={[0, BB.h + 0.2, z]}
            material={M.blackPlastic}
          />
        ))}
        {/* main PCB */}
        <Box size={[1.3, 0.045, 0.68]} position={[0, pcbY, 0]} material={M.pcbBlack} />
        {/* WROOM module: PCB + metal shield + antenna */}
        <Box size={[0.86, 0.03, 0.54]} position={[0.36, pcbY + 0.037, 0]} material={M.pcbBlack} />
        <mesh position={[0.26, pcbY + 0.085, 0]} material={shieldMats} castShadow>
          <boxGeometry args={[0.6, 0.065, 0.48]} />
        </mesh>
        <mesh position={[0.68, pcbY + 0.054, 0]} rotation={[-Math.PI / 2, 0, 0]} material={antMat}>
          <planeGeometry args={[0.2, 0.5]} />
        </mesh>
        {/* micro USB, buttons, regulator, LED */}
        <Box size={[0.14, 0.07, 0.2]} position={[-0.6, pcbY + 0.055, 0]} material={M.steel} />
        <Box size={[0.1, 0.05, 0.1]} position={[-0.42, pcbY + 0.045, 0.2]} material={M.steel} />
        <Box size={[0.1, 0.05, 0.1]} position={[-0.42, pcbY + 0.045, -0.2]} material={M.steel} />
        <Cyl r={0.025} h={0.04} position={[-0.42, pcbY + 0.08, 0.2]} material={M.blackPlastic} />
        <Cyl r={0.025} h={0.04} position={[-0.42, pcbY + 0.08, -0.2]} material={M.blackPlastic} />
        <Box size={[0.12, 0.04, 0.09]} position={[-0.26, pcbY + 0.04, 0.05]} material={M.chip} />
        <Box size={[0.08, 0.03, 0.06]} position={[-0.2, pcbY + 0.035, -0.12]} material={M.chip} />
        <mesh position={[-0.3, pcbY + 0.03, -0.24]}>
          <boxGeometry args={[0.03, 0.02, 0.03]} />
          <meshStandardMaterial color="#ff3030" emissive="#ff2020" emissiveIntensity={2} />
        </mesh>
      </group>
    </Part>
  );
}

function Legs({ from, to }: { from: THREE.Vector3; to: THREE.Vector3 }) {
  // two straight leg segments: vertical into hole, then over to the body
  const a = from;
  const b = to;
  const mid = a.clone().add(b).multiplyScalar(0.5);
  const len = a.distanceTo(b);
  const q = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    b.clone().sub(a).normalize(),
  );
  return (
    <mesh position={mid.toArray()} quaternion={q} material={M.steel}>
      <cylinderGeometry args={[0.008, 0.008, len, 5]} />
    </mesh>
  );
}

function Resistor({
  a,
  b,
  k,
  lift = 0.16,
}: {
  a: THREE.Vector3;
  b: THREE.Vector3;
  k: string;
  lift?: number;
}) {
  const mat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        map: resistorBandsTexture(k, ["#7a4a2a", "#d63b3b", "#7a4a2a", "#d8b25a"]),
        roughness: 0.6,
      }),
    [k],
  );
  const a1 = a.clone().setY(a.y + lift);
  const b1 = b.clone().setY(b.y + lift);
  const mid = a1.clone().add(b1).multiplyScalar(0.5);
  const dir = b1.clone().sub(a1).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  const len = Math.min(0.13, a1.distanceTo(b1) * 0.6);
  return (
    <group>
      <Legs from={a} to={a1} />
      <Legs from={b} to={b1} />
      <Legs from={a1} to={b1} />
      <mesh position={mid.toArray()} quaternion={q} material={mat} castShadow>
        <capsuleGeometry args={[0.032, len, 4, 10]} />
      </mesh>
    </group>
  );
}

const hp = (col: number, ty: number) => new THREE.Vector3(colX(col), BB.h, tyZ(ty));

export function Resistors() {
  return (
    <Part id="resistencias" group="electronica">
      {LEDS.map((l, i) => (
        <Resistor
          key={i}
          k={`led${i}`}
          a={hp(l.cathode, ROW.J)}
          b={hp(l.cathode, RAIL.frontMinus)}
        />
      ))}
      <Resistor k="r1" a={hp(DIVIDER.echoCol, ROW.C)} b={hp(DIVIDER.midCol, ROW.C)} lift={0.12} />
      <Resistor
        k="r2"
        a={hp(DIVIDER.midCol, ROW.E)}
        b={hp(DIVIDER.midCol + 1, RAIL.backMinus)}
        lift={0.3}
      />
    </Part>
  );
}

const LED_COLORS = ["#2fe06a", "#ffc531", "#ff3b3b"];

export function Leds() {
  const mats = useMemo(
    () =>
      LED_COLORS.map(
        (c) =>
          new THREE.MeshStandardMaterial({
            color: c,
            transparent: true,
            opacity: 0.85,
            emissive: c,
            emissiveIntensity: 0.05,
            roughness: 0.2,
          }),
      ),
    [],
  );
  useFrame(() => {
    const { sim, pose } = engine;
    const running = sim.status !== "idle";
    const busy = pose.rfid > 0.1 || pose.ir[0] > 0.1 || pose.ir[1] > 0.1;
    const delivered = pose.stages.entrega === "active" || pose.buzzer > 0.1 || pose.countdown > 0.05;
    const on = [running, busy, delivered];
    mats.forEach((m, i) => (m.emissiveIntensity = on[i] ? 3 : 0.05));
  });
  return (
    <Part id="leds" group="electronica">
      {LEDS.map((l, i) => {
        const a = hp(l.anode, l.row);
        const c = hp(l.cathode, l.row);
        const x = (a.x + c.x) / 2;
        const top = new THREE.Vector3(x, BB.h + 0.2, a.z);
        return (
          <group key={i}>
            <Legs from={a} to={top.clone().setX(a.x + 0.012)} />
            <Legs from={c} to={top.clone().setX(c.x - 0.012)} />
            <mesh position={[x, BB.h + 0.27, a.z]} material={mats[i]!} castShadow>
              <cylinderGeometry args={[0.05, 0.055, 0.12, 16]} />
            </mesh>
            <mesh position={[x, BB.h + 0.33, a.z]} material={mats[i]!}>
              <sphereGeometry args={[0.05, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
            </mesh>
          </group>
        );
      })}
    </Part>
  );
}

export function Buzzer() {
  const a = hp(BUZZER.colPlus, BUZZER.row);
  const b = hp(BUZZER.colMinus, BUZZER.row);
  const x = (a.x + b.x) / 2;
  const ringsRef = useRef<THREE.Group>(null);
  const ringMats = useMemo(
    () =>
      [0, 1].map(
        () =>
          new THREE.MeshBasicMaterial({
            color: "#30D158",
            transparent: true,
            opacity: 0,
            depthWrite: false,
            side: THREE.DoubleSide,
          }),
      ),
    [],
  );

  useFrame((state) => {
    const { buzzer, rfid } = engine.pose;
    const isAlarm = buzzer > 0.08;
    const isDetect = !isAlarm && rfid > 0.15;
    const intensity = isAlarm ? buzzer : isDetect ? rfid : 0;
    const color = isAlarm ? "#ff453a" : "#30D158";
    if (ringsRef.current) {
      ringsRef.current.children.forEach((c, i) => {
        const mat = ringMats[i]!;
        if (intensity <= 0.01) {
          mat.opacity = 0;
          return;
        }
        const k = (state.clock.elapsedTime * (isAlarm ? 2.4 : 3.2) + i / 2) % 1;
        c.position.y = k * 0.35;
        c.scale.setScalar(0.8 + k * 1.4);
        mat.color.set(color);
        mat.opacity = intensity * (1 - k) * 0.85;
      });
    }
  });

  return (
    <Part id="buzzer" group="electronica">
      <Legs from={a} to={a.clone().setY(BB.h + 0.04)} />
      <Legs from={b} to={b.clone().setY(BB.h + 0.04)} />
      <Cyl
        r={0.15}
        h={0.18}
        position={[x, BB.h + 0.13, a.z]}
        material={M.blackPlastic}
        segments={28}
      />
      <Cyl r={0.025} h={0.01} position={[x, BB.h + 0.225, a.z]} material={M.chip} />
      <Box
        size={[0.05, 0.005, 0.014]}
        position={[x - 0.08, BB.h + 0.222, a.z - 0.06]}
        material={M.whitePlastic}
      />
      <Box
        size={[0.014, 0.005, 0.05]}
        position={[x - 0.08, BB.h + 0.222, a.z - 0.06]}
        material={M.whitePlastic}
      />
      <group ref={ringsRef} position={[x, BB.h + 0.24, a.z]}>
        {ringMats.map((m, i) => (
          <mesh key={i} rotation={[-Math.PI / 2, 0, 0]} material={m}>
            <ringGeometry args={[0.14, 0.19, 28]} />
          </mesh>
        ))}
      </group>
    </Part>
  );
}

export function PowerSupplies() {
  const label5v = useMemo(() => {
    const top = new THREE.MeshStandardMaterial({
      map: pcbTexture("psu", "#202226", "5V 3A", "SERVOS"),
      roughness: 0.6,
    });
    return [M.blackPlastic, M.blackPlastic, top, M.blackPlastic, M.blackPlastic, M.blackPlastic];
  }, []);
  const cellMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#2f6fd6", roughness: 0.35, metalness: 0.2 }),
    [],
  );
  return (
    <>
      <Part id="fuente_servos" group="electronica">
        <group position={SUPPLY5V.toArray()}>
          <mesh position={[0, 0.15, 0.1]} material={label5v} castShadow>
            <boxGeometry args={[0.95, 0.3, 0.6]} />
          </mesh>
          {/* screw terminal block */}
          <Box
            size={[0.45, 0.14, 0.16]}
            position={[0, 0.25, -0.25]}
            material={new THREE.MeshStandardMaterial({ color: "#2fa84f" })}
          />
          <Cyl r={0.04} h={0.03} position={[-0.1, 0.33, -0.25]} material={M.steel} />
          <Cyl r={0.04} h={0.03} position={[0.1, 0.33, -0.25]} material={M.steel} />
          {/* barrel cable leaving the board edge */}
          <Cyl r={0.04} h={0.9} position={[0.75, 0.05, 0.1]} axis="x" material={M.rubber} />
        </group>
      </Part>
      <Part id="fuente_motor" group="electronica">
        <group position={BATTERY.toArray()}>
          <Box size={[1.5, 0.06, 0.56]} position={[0, 0.03, 0]} material={M.blackPlastic} />
          <Box size={[1.5, 0.22, 0.04]} position={[0, 0.11, 0.26]} material={M.blackPlastic} />
          <Box size={[1.5, 0.22, 0.04]} position={[0, 0.11, -0.26]} material={M.blackPlastic} />
          <Box size={[0.04, 0.22, 0.56]} position={[-0.73, 0.11, 0]} material={M.blackPlastic} />
          <Box size={[0.04, 0.22, 0.56]} position={[0.73, 0.11, 0]} material={M.blackPlastic} />
          {[-0.12, 0.12].map((z) => (
            <group key={z}>
              <Cyl r={0.1} h={1.3} position={[0, 0.15, z]} axis="x" material={cellMat} />
              <Cyl r={0.04} h={0.04} position={[0.66, 0.15, z]} axis="x" material={M.steel} />
            </group>
          ))}
          {/* rocker switch */}
          <Box size={[0.2, 0.08, 0.12]} position={[-0.4, 0.26, 0.26]} material={M.blackPlastic} />
          <Box
            size={[0.08, 0.05, 0.08]}
            position={[-0.43, 0.32, 0.26]}
            rotation={[0, 0, 0.3]}
            material={new THREE.MeshStandardMaterial({ color: "#d93a3a" })}
          />
        </group>
      </Part>
    </>
  );
}
