import { Edges } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { engine } from "../../engine";
import { BASE, BELT, BIN, CHUTE, GATES_X, LEGS_X, LEG_Z, PLATE_Z, REVIEW } from "../../layout";
import { MOTOR, SERVOS, type ServoSpec } from "../anchors";
import { Bolt, Box, Cyl, Extrusion, M } from "../common";
import { Part } from "../common";
import {
  beltTexture,
  plywoodTexture,
  reviewSignTexture,
  roomSignTexture,
  servoStickerTexture,
} from "../textures";

export const ROOM_COLORS = ["#3fd0e8", "#f0a530"] as const;

export function Base() {
  const mat = useMemo(
    () => new THREE.MeshStandardMaterial({ map: plywoodTexture(), roughness: 0.85 }),
    [],
  );
  const w = BASE.xMax - BASE.xMin;
  const d = BASE.zMax - BASE.zMin;
  return (
    <mesh
      position={[(BASE.xMin + BASE.xMax) / 2, -BASE.thickness / 2, (BASE.zMin + BASE.zMax) / 2]}
      material={mat}
      receiveShadow
    >
      <boxGeometry args={[w, BASE.thickness, d]} />
    </mesh>
  );
}

export function Frame() {
  const halfX = 6.7;
  return (
    <Part id="estructura" group="estructura">
      {LEGS_X.flatMap((x) =>
        [-LEG_Z, LEG_Z].map((z) => (
          <Extrusion key={`${x}${z}`} from={[x, 0, z]} to={[x, 1.45, z]} />
        )),
      )}
      {[-LEG_Z, LEG_Z].map((z) => (
        <Extrusion key={z} from={[-halfX, 0.85, z]} to={[halfX, 0.85, z]} />
      ))}
      {[-6.6, 6.6].map((x) => (
        <Extrusion key={x} from={[x, 0.85, -LEG_Z + 0.1]} to={[x, 0.85, LEG_Z - 0.1]} />
      ))}
      {/* clear acrylic side plates holding the roller shafts */}
      {[-PLATE_Z, PLATE_Z].map((z) => (
        <mesh key={z} position={[0, 1.27, z]} material={M.acrylic}>
          <boxGeometry args={[halfX * 2, 0.64, 0.05]} />
          <Edges color="#8fdcff" />
        </mesh>
      ))}
      {LEGS_X.flatMap((x) =>
        [-1, 1].map((s) => (
          <group key={`${x}${s}`}>
            <Box
              size={[0.16, 0.22, 0.05]}
              position={[x, 1.3, s * 0.9975]}
              material={M.darkAluminum}
            />
            <Bolt position={[x, 1.3, s * 1.025]} axis="z" />
          </group>
        )),
      )}
      {[BELT.xMin, BELT.xMax].flatMap((x) =>
        [-1, 1].map((s) => (
          <Cyl
            key={`${x}${s}`}
            r={0.1}
            h={0.08}
            position={[x, BELT.rollerY, s * 1.0]}
            axis="z"
            material={M.steel}
          />
        )),
      )}
      {/* feed shelf */}
      <mesh position={[-5.7, 1.575, -1.515]} material={M.acrylic}>
        <boxGeometry args={[3.4, 0.05, 1.07]} />
        <Edges color="#8fdcff" />
      </mesh>
      <mesh position={[-7.375, 1.75, -1.515]} material={M.acrylic}>
        <boxGeometry args={[0.05, 0.3, 1.07]} />
        <Edges color="#8fdcff" />
      </mesh>
      <Extrusion from={[-7.2, 0, -1.9]} to={[-7.2, 1.55, -1.9]} size={0.15} />
      <Extrusion from={[-4.3, 0, -1.9]} to={[-4.3, 1.55, -1.9]} size={0.15} />
    </Part>
  );
}

export function Exits() {
  const L = Math.hypot(CHUTE.zEnd - CHUTE.zStart, CHUTE.yStart - CHUTE.yEnd);
  const slope = Math.atan2(CHUTE.yStart - CHUTE.yEnd, CHUTE.zEnd - CHUTE.zStart);
  const mats = useMemo(
    () =>
      ROOM_COLORS.map(
        (c) =>
          new THREE.MeshPhysicalMaterial({
            color: c,
            transparent: true,
            opacity: 0.35,
            roughness: 0.1,
            depthWrite: false,
          }),
      ),
    [],
  );
  const signs = useMemo(
    () =>
      ROOM_COLORS.map(
        (c, i) =>
          new THREE.MeshBasicMaterial({
            map: roomSignTexture((i + 1) as 1 | 2, c),
            toneMapped: false,
          }),
      ),
    [],
  );
  const bz = (BIN.zMin + BIN.zMax) / 2;
  const bd = BIN.zMax - BIN.zMin;
  return (
    <Part id="salidas" group="estructura">
      {GATES_X.map((gx, i) => (
        <group key={gx}>
          <group
            position={[gx, (CHUTE.yStart + CHUTE.yEnd) / 2 - 0.02, (CHUTE.zStart + CHUTE.zEnd) / 2]}
            rotation={[slope, 0, 0]}
          >
            <mesh material={mats[i]!}>
              <boxGeometry args={[CHUTE.width, 0.04, L]} />
              <Edges color={ROOM_COLORS[i]!} />
            </mesh>
            {[-1, 1].map((s) => (
              <mesh key={s} position={[(s * CHUTE.width) / 2, 0.13, 0]} material={M.acrylic}>
                <boxGeometry args={[0.04, 0.26, L]} />
                <Edges color="#8fdcff" />
              </mesh>
            ))}
          </group>
          {[-0.6, 0.6].map((dx) => (
            <Extrusion key={dx} from={[gx + dx, 0, 2.35]} to={[gx + dx, 0.68, 2.35]} size={0.1} />
          ))}
          {/* bin */}
          <group position={[gx, 0, bz]}>
            <Box size={[1.8, BIN.floor, bd]} position={[0, BIN.floor / 2, 0]} material={mats[i]!} />
            <mesh position={[0, BIN.height / 2, bd / 2]} material={mats[i]!}>
              <boxGeometry args={[1.8, BIN.height, 0.05]} />
              <Edges color={ROOM_COLORS[i]!} />
            </mesh>
            <mesh position={[0, 0.25, -bd / 2]} material={mats[i]!}>
              <boxGeometry args={[1.8, 0.5, 0.05]} />
              <Edges color={ROOM_COLORS[i]!} />
            </mesh>
            {[-0.9, 0.9].map((x) => (
              <mesh key={x} position={[x, BIN.height / 2, 0]} material={mats[i]!}>
                <boxGeometry args={[0.05, BIN.height, bd]} />
                <Edges color={ROOM_COLORS[i]!} />
              </mesh>
            ))}
            <mesh position={[0, BIN.height / 2, bd / 2 + 0.03]} material={signs[i]!}>
              <planeGeometry args={[1.6, 0.5]} />
            </mesh>
          </group>
        </group>
      ))}
    </Part>
  );
}

export function Belt() {
  const mat = useMemo(
    () => new THREE.MeshStandardMaterial({ map: beltTexture(), roughness: 0.85 }),
    [],
  );
  const rollers = useRef<THREE.Group[]>([]);
  const len = BELT.xMax - BELT.xMin;
  useFrame(() => {
    if (mat.map) mat.map.offset.x = (-(engine.beltOffset / len) * 12) % 1;
    rollers.current.forEach((r) => r && (r.rotation.z = -engine.beltOffset / BELT.rollerR));
  });
  const R = BELT.rollerR + 0.0125;
  return (
    <Part id="banda" group="banda">
      <mesh position={[0, BELT.top - 0.0125, 0]} material={mat} receiveShadow castShadow>
        <boxGeometry args={[len, 0.025, BELT.width]} />
      </mesh>
      <mesh position={[0, BELT.rollerY - R, 0]} material={mat}>
        <boxGeometry args={[len, 0.025, BELT.width]} />
      </mesh>
      {(
        [
          [BELT.xMax, 0],
          [BELT.xMin, Math.PI],
        ] as const
      ).map(([x, th]) => (
        <mesh
          key={x}
          position={[x, BELT.rollerY, 0]}
          rotation={[Math.PI / 2, 0, 0]}
          material={M.rubber}
        >
          <cylinderGeometry args={[R, R, BELT.width, 24, 1, true, th, Math.PI]} />
        </mesh>
      ))}
      {[BELT.xMin, BELT.xMax].map((x, i) => (
        <group
          key={x}
          position={[x, BELT.rollerY, 0]}
          ref={(g) => {
            if (g) rollers.current[i] = g;
          }}
        >
          <Cyl
            r={BELT.rollerR - 0.005}
            h={BELT.width + 0.04}
            axis="z"
            material={M.steel}
            segments={28}
          />
          <Cyl
            r={0.05}
            h={i === 1 ? 2.3 : 2.1}
            position={[0, 0, i === 1 ? -0.1 : 0]}
            axis="z"
            material={M.steel}
          />
          <Box
            size={[0.25, 0.04, 0.02]}
            position={[0.1, 0, BELT.width / 2 + 0.03]}
            material={M.darkAluminum}
          />
        </group>
      ))}
      <Box size={[11.8, 0.02, 1.4]} position={[0, BELT.top - 0.035, 0]} material={M.darkAluminum} />
    </Part>
  );
}

export function Motor() {
  const coupling = useRef<THREE.Group>(null);
  const gear = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#8f8a7a", metalness: 0.8, roughness: 0.35 }),
    [],
  );
  const sticker = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#2f6fd6", roughness: 0.5 }),
    [],
  );
  useFrame(() => {
    if (coupling.current) coupling.current.rotation.z = -engine.beltOffset / BELT.rollerR;
  });
  return (
    <Part id="motor" group="actuadores">
      <Extrusion from={[MOTOR.x, 0, -1.31]} to={[MOTOR.x, MOTOR.y - 0.33, -1.31]} size={0.15} />
      <group position={[MOTOR.x, MOTOR.y, 0]}>
        <group ref={coupling} position={[0, 0, -1.2]}>
          <Cyl r={0.09} h={0.2} axis="z" material={M.brass} />
          <Box size={[0.04, 0.04, 0.06]} position={[0, 0.09, 0]} material={M.bolt} />
        </group>
        <Box size={[0.66, 0.66, 0.04]} position={[0, 0, -1.31]} material={M.aluminum} />
        {(
          [
            [-0.24, -0.24],
            [0.24, -0.24],
            [-0.24, 0.24],
            [0.24, 0.24],
          ] as const
        ).map(([x, y], i) => (
          <Bolt key={i} position={[x, y, -1.28]} axis="z" />
        ))}
        <Cyl r={0.25} h={0.32} position={[0, 0, -1.49]} axis="z" material={gear} segments={28} />
        <Cyl
          r={0.23}
          h={0.55}
          position={[0, 0, -1.925]}
          axis="z"
          material={M.steel}
          segments={28}
        />
        <Cyl r={0.232} h={0.2} position={[0, 0, -1.9]} axis="z" material={sticker} segments={28} />
        <Cyl r={0.2} h={0.08} position={[0, 0, -2.24]} axis="z" material={M.blackPlastic} />
        <Box size={[0.04, 0.08, 0.06]} position={[-0.08, 0, -2.29]} material={M.brass} />
        <Box size={[0.04, 0.08, 0.06]} position={[0.08, 0, -2.29]} material={M.brass} />
      </group>
    </Part>
  );
}

function Servo({ spec, k }: { spec: ServoSpec; k: number }) {
  const arm = useRef<THREE.Group>(null);
  const sticker = useMemo(
    () => new THREE.MeshStandardMaterial({ map: servoStickerTexture(), roughness: 0.5 }),
    [],
  );
  useFrame(() => {
    if (arm.current) arm.current.rotation.y = -spec.sweep * (engine.pose.servo[k] ?? 0);
  });
  return (
    <Part id={spec.id} group="actuadores">
      <group position={spec.pivot.toArray()}>
        <Box size={[0.8, 0.76, 0.4]} position={[-0.2, -0.45, 0]} material={M.blackPlastic} />
        <mesh position={[-0.2, -0.5, 0.202]} material={sticker}>
          <planeGeometry args={[0.6, 0.3]} />
        </mesh>
        <mesh position={[-0.2, -0.5, -0.202]} rotation={[0, Math.PI, 0]} material={sticker}>
          <planeGeometry args={[0.6, 0.3]} />
        </mesh>
        <Box size={[1.12, 0.05, 0.4]} position={[-0.2, -0.25, 0]} material={M.blackPlastic} />
        {[-0.66, 0.26].map((x) => (
          <group key={x}>
            <Bolt position={[x, -0.22, 0]} />
            <Extrusion from={[x, -spec.pivot.y, 0]} to={[x, -0.275, 0]} size={0.12} />
          </group>
        ))}
        <Cyl r={0.15} h={0.06} position={[0, -0.04, 0]} material={M.blackPlastic} />
        <Cyl r={0.05} h={0.06} position={[0, 0, 0]} material={M.brass} />
        <group ref={arm} position={[0, 0.02, 0]}>
          <Box size={[0.5, 0.04, 0.1]} position={[0, 0.02, 0]} material={M.whitePlastic} />
          <Box size={[0.1, 0.04, 0.5]} position={[0, 0.02, 0]} material={M.whitePlastic} />
          <Box
            size={[spec.len, 0.05, 0.1]}
            position={[spec.len / 2, 0.06, 0]}
            material={M.aluminum}
          />
          <Box
            size={[0.9, 0.42, 0.04]}
            position={[spec.len - 0.45, -0.1, 0.08]}
            material={M.darkAluminum}
          />
        </group>
      </group>
    </Part>
  );
}

export function Servos() {
  return (
    <>
      {SERVOS.map((s, k) => (
        <Servo key={s.id} spec={s} k={k} />
      ))}
    </>
  );
}

export function ReviewBox() {
  const beacon = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: "#ff5a4f",
        emissive: "#ff2a1f",
        emissiveIntensity: 0.05,
        roughness: 0.35,
      }),
    [],
  );
  const wall = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: "#ff5a4f",
        transparent: true,
        opacity: 0.24,
        roughness: 0.15,
        depthWrite: false,
      }),
    [],
  );
  const sign = useMemo(
    () => new THREE.MeshBasicMaterial({ map: reviewSignTexture(), toneMapped: false }),
    [],
  );
  useFrame((state) => {
    beacon.emissiveIntensity =
      engine.pose.buzzer > 0.05 ? 2.6 + Math.sin(state.clock.elapsedTime * 18) * 1.8 : 0.05;
  });
  const bd = REVIEW.d;
  return (
    <Part id="revision" group="estructura">
      <group position={[REVIEW.x, 0, REVIEW.z]}>
        <Box
          size={[REVIEW.w, REVIEW.floor, bd]}
          position={[0, REVIEW.floor / 2, 0]}
          material={wall}
        />
        <mesh position={[0, 0.3, bd / 2]} material={wall}>
          <boxGeometry args={[REVIEW.w, 0.6, 0.05]} />
          <Edges color="#ff5a4f" />
        </mesh>
        <mesh position={[0, REVIEW.h / 2, -bd / 2]} material={wall}>
          <boxGeometry args={[REVIEW.w, REVIEW.h, 0.05]} />
          <Edges color="#ff5a4f" />
        </mesh>
        {[-1, 1].map((s) => (
          <mesh key={s} position={[(s * REVIEW.w) / 2, REVIEW.h / 2, 0]} material={wall}>
            <boxGeometry args={[0.05, REVIEW.h, bd]} />
            <Edges color="#ff5a4f" />
          </mesh>
        ))}
        <mesh position={[0, REVIEW.h / 2, bd / 2 + 0.03]} material={sign}>
          <planeGeometry args={[1.1, 0.34]} />
        </mesh>
        <Cyl r={0.08} h={0.18} position={[0, REVIEW.h + 0.09, -bd / 2 + 0.15]} material={beacon} />
      </group>
    </Part>
  );
}
