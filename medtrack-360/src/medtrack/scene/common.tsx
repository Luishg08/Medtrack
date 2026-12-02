import type { ThreeElements, ThreeEvent } from "@react-three/fiber";
import type { ReactNode } from "react";
import * as THREE from "three";
import type { GroupId } from "../inventory";
import { useMedtrack } from "../store";

export const M = {
  aluminum: new THREE.MeshStandardMaterial({ color: "#b8c0c8", metalness: 0.85, roughness: 0.32 }),
  darkAluminum: new THREE.MeshStandardMaterial({
    color: "#8a929b",
    metalness: 0.8,
    roughness: 0.4,
  }),
  steel: new THREE.MeshStandardMaterial({ color: "#d4d8dc", metalness: 0.95, roughness: 0.2 }),
  acrylic: new THREE.MeshPhysicalMaterial({
    color: "#d8f0ff",
    metalness: 0,
    roughness: 0.05,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    side: THREE.DoubleSide,
  }),
  acrylicEdge: new THREE.MeshStandardMaterial({
    color: "#9fd8f0",
    transparent: true,
    opacity: 0.55,
    roughness: 0.1,
  }),
  blackPlastic: new THREE.MeshStandardMaterial({ color: "#151618", roughness: 0.55 }),
  whitePlastic: new THREE.MeshStandardMaterial({ color: "#eeeeea", roughness: 0.6 }),
  gold: new THREE.MeshStandardMaterial({ color: "#d8b25a", metalness: 0.9, roughness: 0.3 }),
  brass: new THREE.MeshStandardMaterial({ color: "#c9a14a", metalness: 0.85, roughness: 0.35 }),
  rubber: new THREE.MeshStandardMaterial({ color: "#1b1c1d", roughness: 0.9 }),
  chip: new THREE.MeshStandardMaterial({ color: "#1d1e21", roughness: 0.45 }),
  pcbBlue: new THREE.MeshStandardMaterial({ color: "#1b4fa8", roughness: 0.55 }),
  pcbBlack: new THREE.MeshStandardMaterial({ color: "#18191b", roughness: 0.5 }),
  pcbGreen: new THREE.MeshStandardMaterial({ color: "#1f6b3a", roughness: 0.55 }),
  pcbRed: new THREE.MeshStandardMaterial({ color: "#a8232b", roughness: 0.55 }),
  dhtBlue: new THREE.MeshStandardMaterial({ color: "#3d9be0", roughness: 0.45 }),
  dhtInside: new THREE.MeshStandardMaterial({ color: "#0d1a26", roughness: 0.9 }),
  bolt: new THREE.MeshStandardMaterial({ color: "#5d636a", metalness: 0.9, roughness: 0.3 }),
};

type GroupProps = Omit<ThreeElements["group"], "children" | "id" | "name">;

export function Part({
  id,
  group,
  children,
  ...props
}: { id: string; group: GroupId; children: ReactNode } & GroupProps) {
  const hidden = useMedtrack((s) => s.hidden[group]);
  const select = useMedtrack((s) => s.select);
  if (hidden) return null;
  return (
    <group
      name={`sel:${id}`}
      {...props}
      onClick={(e: ThreeEvent<MouseEvent>) => {
        e.stopPropagation();
        select(id);
      }}
      onPointerOver={(e: ThreeEvent<PointerEvent>) => {
        e.stopPropagation();
        document.body.style.cursor = "pointer";
      }}
      onPointerOut={() => {
        document.body.style.cursor = "auto";
      }}
    >
      {children}
    </group>
  );
}

type V3 = [number, number, number];

export function Box({
  size,
  position,
  material,
  rotation,
}: {
  size: V3;
  position?: V3;
  material: THREE.Material;
  rotation?: V3;
}) {
  return (
    <mesh
      {...(position ? { position } : {})}
      {...(rotation ? { rotation } : {})}
      material={material}
      castShadow
      receiveShadow
    >
      <boxGeometry args={size} />
    </mesh>
  );
}

/** Cylinder along an axis. */
export function Cyl({
  r,
  h,
  position,
  axis = "y",
  material,
  segments = 20,
  r2,
}: {
  r: number;
  h: number;
  position?: V3;
  axis?: "x" | "y" | "z";
  material: THREE.Material;
  segments?: number;
  r2?: number;
}) {
  const rotation: V3 =
    axis === "x" ? [0, 0, Math.PI / 2] : axis === "z" ? [Math.PI / 2, 0, 0] : [0, 0, 0];
  return (
    <mesh {...(position ? { position } : {})} rotation={rotation} material={material} castShadow>
      <cylinderGeometry args={[r2 ?? r, r, h, segments]} />
    </mesh>
  );
}

/** Aluminum slotted extrusion along an axis, from a to b. */
export function Extrusion({ from, to, size = 0.2 }: { from: V3; to: V3; size?: number }) {
  const a = new THREE.Vector3(...from);
  const b = new THREE.Vector3(...to);
  const mid = a.clone().add(b).multiplyScalar(0.5);
  const len = a.distanceTo(b);
  const dir = b.clone().sub(a).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  return (
    <group position={mid.toArray()} quaternion={q}>
      <mesh material={M.aluminum} castShadow receiveShadow>
        <boxGeometry args={[size, len, size]} />
      </mesh>
      {/* T-slots on 4 faces */}
      {[0, 1, 2, 3].map((i) => {
        const ang = (i * Math.PI) / 2;
        return (
          <mesh
            key={i}
            position={[Math.sin(ang) * (size / 2 + 0.001), 0, Math.cos(ang) * (size / 2 + 0.001)]}
            rotation={[0, ang, 0]}
            material={M.darkAluminum}
          >
            <planeGeometry args={[size * 0.28, len]} />
          </mesh>
        );
      })}
    </group>
  );
}

export function Bolt({ position, axis = "y" }: { position: V3; axis?: "x" | "y" | "z" }) {
  return <Cyl r={0.035} h={0.03} position={position} axis={axis} material={M.bolt} segments={6} />;
}
