import { Edges } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { engine } from "../../engine";
import { BIN, FEED, GATES_X, LEG_Z, US_X } from "../../layout";
import { DHT, DHT_PCB_H, HCSR, IR1, IR2, RC522 } from "../anchors";
import { Bolt, Box, Cyl, Extrusion, M, Part } from "../common";
import { pcbTexture, rfidAntennaTexture, sonarFaceTexture } from "../textures";

const glowMat = (color = "#4fe3ff") =>
  new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

const faceMats = (front: THREE.Material, base: THREE.Material) => [
  base,
  base,
  base,
  base,
  front,
  base,
];

export function Rc522() {
  const mats = useMemo(
    () =>
      faceMats(
        new THREE.MeshStandardMaterial({ map: rfidAntennaTexture(), roughness: 0.5 }),
        M.pcbBlue,
      ),
    [],
  );
  const glow = useMemo(() => glowMat(), []);
  const rings = useRef<THREE.Group>(null);
  useFrame((state) => {
    const a = engine.pose.rfid;
    glow.opacity = a * 0.35;
    if (rings.current) {
      rings.current.children.forEach((c, i) => {
        const k = (state.clock.elapsedTime * 1.4 + i / 3) % 1;
        c.position.z = 0.04 + k * 0.5;
        c.scale.setScalar(0.6 + k * 0.7);
        ((c as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = a * (1 - k) * 0.8;
      });
    }
  });
  const ringMats = useMemo(() => [glowMat(), glowMat(), glowMat()], []);
  return (
    <Part id="rc522" group="sensores">
      {/* post + arm behind the identification station, before the belt */}
      <Extrusion from={[FEED.x, 0, -2.55]} to={[FEED.x, 3.05, -2.55]} size={0.15} />
      <Extrusion from={[FEED.x, 3.02, -2.55]} to={[FEED.x, 3.02, FEED.z - 0.12]} size={0.15} />
      <mesh position={[FEED.x, 2.99, FEED.z - 0.12]} material={M.acrylic}>
        <boxGeometry args={[0.5, 0.05, 0.62]} />
        <Edges color="#8fdcff" />
      </mesh>
      <Box
        size={[0.4, 0.12, 0.08]}
        position={[FEED.x, 2.92, FEED.z - 0.3]}
        material={M.acrylicEdge}
      />
      <group position={RC522.pos.toArray()} rotation={[RC522.rotX, 0, 0]}>
        <mesh material={mats} castShadow>
          <boxGeometry args={[1.2, 0.8, 0.03]} />
        </mesh>
        <Box size={[0.2, 0.2, 0.03]} position={[0.36, 0.02, 0.03]} material={M.chip} />
        <Box size={[0.12, 0.05, 0.04]} position={[0.42, -0.18, 0.03]} material={M.steel} />
        <Box size={[0.84, 0.08, 0.09]} position={[0, -0.34, -0.06]} material={M.blackPlastic} />
        {(
          [
            [-0.54, 0.34],
            [0.54, 0.34],
            [-0.54, -0.24],
            [0.54, -0.24],
          ] as const
        ).map(([x, y], i) => (
          <Bolt key={i} position={[x, y, 0.02]} axis="z" />
        ))}
        <mesh position={[-0.12, 0.02, 0.02]} material={glow}>
          <planeGeometry args={[0.66, 0.6]} />
        </mesh>
        <group ref={rings} position={[-0.12, 0.02, 0]}>
          {ringMats.map((m, i) => (
            <mesh key={i} material={m}>
              <ringGeometry args={[0.24, 0.28, 32]} />
            </mesh>
          ))}
        </group>
      </group>
    </Part>
  );
}

export function HcSr04() {
  const mats = useMemo(
    () =>
      faceMats(
        new THREE.MeshStandardMaterial({
          map: pcbTexture("hc", "#1b4fa8", "HC-SR04", "T      R"),
          roughness: 0.5,
        }),
        M.pcbBlue,
      ),
    [],
  );
  const faceMat = useMemo(
    () => new THREE.MeshStandardMaterial({ map: sonarFaceTexture(), roughness: 0.8 }),
    [],
  );
  const cone = useMemo(() => glowMat(), []);
  useFrame(() => {
    cone.opacity = engine.pose.ultrasonic * 0.28;
  });
  return (
    <Part id="hcsr04" group="sensores">
      <Extrusion from={[US_X, 0, -1.55]} to={[US_X, 2.3, -1.55]} size={0.15} />
      <mesh position={[US_X, 2.05, -1.305]} material={M.acrylic}>
        <boxGeometry args={[0.5, 0.32, 0.34]} />
        <Edges color="#8fdcff" />
      </mesh>
      <group position={HCSR.pos.toArray()}>
        <mesh material={mats} castShadow>
          <boxGeometry args={[0.9, 0.4, 0.03]} />
        </mesh>
        {[-0.26, 0.26].map((x) => (
          <group key={x}>
            <Cyl
              r={0.16}
              h={0.24}
              position={[x, 0.02, 0.135]}
              axis="z"
              material={M.steel}
              segments={28}
            />
            <mesh position={[x, 0.02, 0.256]} material={faceMat}>
              <circleGeometry args={[0.155, 28]} />
            </mesh>
            <mesh
              position={[x, 0.02, 0.256 + 0.21]}
              rotation={[-Math.PI / 2, 0, 0]}
              material={cone}
            >
              <coneGeometry args={[0.32, 0.42, 24, 1, true]} />
            </mesh>
          </group>
        ))}
        <mesh position={[0, 0.13, 0.04]} rotation={[0, 0, Math.PI / 2]} material={M.steel}>
          <capsuleGeometry args={[0.03, 0.08, 4, 8]} />
        </mesh>
        <Box size={[0.32, 0.08, 0.07]} position={[0, -0.24, 0]} material={M.blackPlastic} />
      </group>
    </Part>
  );
}

/** 3D Infrared obstacle/drop sensor mounted on Room 1 or Room 2 box edge. */
function IrSensor({ room }: { room: 1 | 2 }) {
  const id = room === 1 ? "ir1" : "ir2";
  const anchor = room === 1 ? IR1 : IR2;
  const gx = GATES_X[room - 1] ?? GATES_X[0];
  const pcbMats = useMemo(
    () =>
      faceMats(
        new THREE.MeshStandardMaterial({
          map: pcbTexture(`ir${room}`, "#1b4fa8", `IR-H0${room}`, room === 1 ? "GPIO 34" : "GPIO 35"),
          roughness: 0.5,
        }),
        M.pcbBlue,
      ),
    [room],
  );
  const statusLed = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: "#30D158",
        emissive: "#30D158",
        emissiveIntensity: 0.1,
      }),
    [],
  );
  const txDome = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: "#d8f0ff",
        transparent: true,
        opacity: 0.75,
        roughness: 0.15,
      }),
    [],
  );
  const rxDome = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: "#151618",
        roughness: 0.2,
        metalness: 0.2,
      }),
    [],
  );
  const beamMat = useMemo(() => glowMat("#30D158"), []);
  const haloMat = useMemo(() => glowMat("#30D158"), []);

  useFrame((state) => {
    const a = engine.pose.ir[room - 1] ?? 0;
    const pulse = a > 0.05 ? 0.75 + 0.25 * Math.sin(state.clock.elapsedTime * 12) : 0;
    statusLed.emissiveIntensity = a > 0.05 ? 3.5 * pulse : 0.12;
    beamMat.opacity = a * 0.45 * (0.8 + 0.2 * Math.sin(state.clock.elapsedTime * 10));
    haloMat.opacity = a * 0.35;
  });

  return (
    <Part id={id} group="sensores">
      {/* Mount bracket on the inner rim of the room bin */}
      <Extrusion from={[gx, 0.48, BIN.zMin + 0.02]} to={[gx, 0.9, BIN.zMin + 0.02]} size={0.09} />
      <group position={anchor.pos.toArray()}>
        {/* PCB module */}
        <mesh material={pcbMats} castShadow>
          <boxGeometry args={[0.52, 0.34, 0.03]} />
        </mesh>
        {/* Potentiometer (blue square with brass screw) */}
        <Box size={[0.11, 0.11, 0.05]} position={[0, 0.04, 0.03]} material={M.dhtBlue} />
        <Cyl r={0.025} h={0.02} position={[0, 0.04, 0.06]} axis="z" material={M.brass} />
        {/* LM393 comparator chip */}
        <Box size={[0.12, 0.08, 0.025]} position={[0, -0.08, 0.025]} material={M.chip} />
        {/* Power LED (red) + Detection LED (green) */}
        <mesh position={[-0.17, 0.1, 0.025]}>
          <boxGeometry args={[0.04, 0.025, 0.02]} />
          <meshStandardMaterial color="#ff3b3b" emissive="#ff2020" emissiveIntensity={2.2} />
        </mesh>
        <mesh position={[0.17, 0.1, 0.025]} material={statusLed}>
          <boxGeometry args={[0.045, 0.03, 0.02]} />
        </mesh>
        {/* IR Emitter LED (clear) and Photodiode Receiver (dark) pointing into the bin (+z) */}
        <group position={[-0.13, -0.02, 0.09]}>
          <Cyl r={0.045} h={0.14} axis="z" material={txDome} segments={18} />
          <mesh position={[0, 0, 0.07]} material={txDome}>
            <sphereGeometry args={[0.045, 16, 12]} />
          </mesh>
        </group>
        <group position={[0.13, -0.02, 0.09]}>
          <Cyl r={0.045} h={0.14} axis="z" material={rxDome} segments={18} />
          <mesh position={[0, 0, 0.07]} material={rxDome}>
            <sphereGeometry args={[0.045, 16, 12]} />
          </mesh>
        </group>
        {/* Pin header at bottom */}
        <Box size={[0.28, 0.07, 0.07]} position={[0, -0.2, -0.03]} material={M.blackPlastic} />
        {/* Active green IR beam & halo across the bin when triggered */}
        <mesh position={[0, -0.08, 0.52]} rotation={[Math.PI / 2, 0, 0]} material={beamMat}>
          <coneGeometry args={[0.42, 0.85, 24, 1, true]} />
        </mesh>
        <mesh position={[0, -0.35, 0.55]} rotation={[-Math.PI / 2, 0, 0]} material={haloMat}>
          <ringGeometry args={[0.22, 0.58, 32]} />
        </mesh>
      </group>
    </Part>
  );
}

export function IrSensors() {
  return (
    <>
      <IrSensor room={1} />
      <IrSensor room={2} />
    </>
  );
}

export function Dht11() {
  const label = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        map: pcbTexture("dht", "#18191b", "DHT11", "+ OUT -"),
        roughness: 0.5,
      }),
    [],
  );
  const dataLed = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: "#2fe06a",
        emissive: "#2fe06a",
        emissiveIntensity: 0,
      }),
    [],
  );
  useFrame(() => {
    dataLed.emissiveIntensity = engine.dhtFlash < 0.3 ? 4 : 0.05;
  });
  const cols = 4;
  const rows = 5;
  const bw = 0.035;
  const W = 0.42;
  const H = 0.5;
  const hy = 0.12; // housing centre on the PCB
  const holeW = (W - (cols + 1) * bw) / cols;
  const holeH = (H - (rows + 1) * bw) / rows;
  const legFront = LEG_Z + 0.1;
  const bracketDepth = DHT.pos.z - 0.015 - legFront;
  return (
    <Part id="dht11" group="sensores">
      <group position={DHT.pos.toArray()}>
        {/* acrylic stand-off bolted to the aluminium leg */}
        <mesh position={[0, 0.28, -0.015 - bracketDepth / 2]} material={M.acrylic}>
          <boxGeometry args={[0.32, 0.3, bracketDepth]} />
          <Edges color="#8fdcff" />
        </mesh>
        <Box size={[0.5, DHT_PCB_H, 0.03]} material={M.pcbBlack} />
        {/* blue housing with the characteristic front grille */}
        <Box size={[W, H, 0.12]} position={[0, hy, 0.075]} material={M.dhtBlue} />
        <mesh position={[0, hy, 0.136]} material={M.dhtInside}>
          <planeGeometry args={[W - 0.01, H - 0.01]} />
        </mesh>
        {Array.from({ length: cols + 1 }, (_, k) => (
          <Box
            key={`v${k}`}
            size={[bw, H, 0.045]}
            position={[-W / 2 + bw / 2 + k * (bw + holeW), hy, 0.1575]}
            material={M.dhtBlue}
          />
        ))}
        {Array.from({ length: rows + 1 }, (_, k) => (
          <Box
            key={`h${k}`}
            size={[W, bw, 0.045]}
            position={[0, hy - H / 2 + bw / 2 + k * (bw + holeH), 0.1575]}
            material={M.dhtBlue}
          />
        ))}
        <Bolt position={[0, 0.41, 0.02]} axis="z" />
        <mesh position={[0, -0.25, 0.016]} material={label}>
          <planeGeometry args={[0.46, 0.18]} />
        </mesh>
        <mesh position={[0.17, -0.38, 0.025]}>
          <boxGeometry args={[0.04, 0.025, 0.02]} />
          <meshStandardMaterial color="#ff3b3b" emissive="#ff2020" emissiveIntensity={2.5} />
        </mesh>
        <mesh position={[-0.17, -0.38, 0.025]} material={dataLed}>
          <boxGeometry args={[0.04, 0.025, 0.02]} />
        </mesh>
        <Box size={[0.07, 0.03, 0.02]} position={[0, -0.37, 0.025]} material={M.chip} />
        <Box
          size={[0.3, 0.08, 0.08]}
          position={[0, -DHT_PCB_H / 2 - 0.04, 0]}
          material={M.blackPlastic}
        />
      </group>
    </Part>
  );
}
