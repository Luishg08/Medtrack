import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { engine } from "../../engine";
import { BIN, GATES_X, PKG, REVIEW } from "../../layout";
import { packageFor, PACKAGES } from "../../sim/simulation";
import { Cyl, M, Part } from "../common";
import { packageLabelTexture, packageTopTexture, rfidCardTexture } from "../textures";

function usePackageMats(i: number) {
  return useMemo(() => {
    const p = packageFor(i);
    const accent = p.color || (p.room === 1 ? "#dc2626" : "#16a34a");
    const spec = { id: p.id, name: `${p.name} (${p.colorName})`, accent };
    const side = new THREE.MeshStandardMaterial({ color: accent, roughness: 0.55 });
    const label = new THREE.MeshStandardMaterial({
      map: packageLabelTexture(spec),
      roughness: 0.6,
    });
    const top = new THREE.MeshStandardMaterial({ map: packageTopTexture(spec), roughness: 0.6 });
    return [side, side, top, side, label, label];
  }, [i]);
}

function RfidCard() {
  const mats = useMemo(() => {
    const top = new THREE.MeshStandardMaterial({ map: rfidCardTexture(), roughness: 0.4 });
    const w = new THREE.MeshStandardMaterial({ color: "#fbfbfb", roughness: 0.4 });
    return [w, w, top, w, w, w];
  }, []);
  return (
    <Part id="tarjeta" group="paquetes">
      <mesh position={[0, PKG.ly / 2 + 0.008, 0]} material={mats} castShadow>
        <boxGeometry args={[1.25, 0.014, 0.78]} />
      </mesh>
    </Part>
  );
}

function RfidKeyfob() {
  const blue = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#2f6fd6", roughness: 0.35 }),
    [],
  );
  return (
    <Part id="llavero" group="paquetes">
      <group position={[-0.15, PKG.ly / 2 + 0.035, 0.05]} rotation={[0, 0.4, 0]}>
        <Cyl r={0.2} h={0.06} material={blue} segments={28} />
        <mesh position={[0.2, 0, 0]} material={blue} castShadow>
          <boxGeometry args={[0.24, 0.06, 0.22]} />
        </mesh>
        <Cyl r={0.04} h={0.065} position={[0.26, 0, 0]} material={M.chip} />
        <mesh position={[0.4, 0, 0]} rotation={[Math.PI / 2, 0, 0]} material={M.steel}>
          <torusGeometry args={[0.13, 0.016, 8, 24]} />
        </mesh>
      </group>
    </Part>
  );
}

function PackageBox({ i }: { i: number }) {
  const ref = useRef<THREE.Group>(null);
  const mats = usePackageMats(i);
  useFrame(() => {
    const g = ref.current;
    if (!g) return;
    const pose = engine.pose;
    const active = pose.pkgIndex === i;
    // Only the package of the current cycle is on the station/belt; the rest
    // wait out of sight (they are re-created at the station on their turn).
    g.visible = active;
    const p = active ? pose.pkg : pose.waiting;
    g.position.set(p.x, p.y, p.z);
    g.rotation.x = active ? pose.pkg.rx : 0;
  });
  return (
    <group ref={ref}>
      <mesh material={mats} castShadow receiveShadow>
        <boxGeometry args={[PKG.lx, PKG.ly, PKG.lz]} />
      </mesh>
      {packageFor(i).tag === "card" ? <RfidCard /> : <RfidKeyfob />}
    </group>
  );
}

function DeliveredCopy({ room }: { room: 1 | 2 }) {
  const ref = useRef<THREE.Mesh>(null);
  const i = PACKAGES.findIndex((p) => p.room === room);
  const mats = usePackageMats(i);
  useFrame(() => {
    if (ref.current) ref.current.visible = (engine.sim.delivered[room - 1] ?? 0) > 0;
  });
  return (
    <mesh
      ref={ref}
      visible={false}
      position={[
        GATES_X[room - 1] ?? GATES_X[0],
        BIN.floor + PKG.ly / 2,
        (BIN.zMin + BIN.zMax) / 2,
      ]}
      rotation={[0, 0.06, 0]}
      material={mats}
      castShadow
    >
      <boxGeometry args={[PKG.lx, PKG.ly, PKG.lz]} />
    </mesh>
  );
}

function ReviewCopy({ i }: { i: number }) {
  const ref = useRef<THREE.Mesh>(null);
  const mats = usePackageMats(i);
  useFrame(() => {
    if (ref.current) ref.current.visible = engine.sim.rejected > 0 && engine.sim.reviewPkg === i;
  });
  return (
    <mesh
      ref={ref}
      visible={false}
      position={[REVIEW.x, REVIEW.floor + PKG.ly / 2, REVIEW.z]}
      rotation={[0, -0.08, 0]}
      material={mats}
      castShadow
    >
      <boxGeometry args={[PKG.lx, PKG.ly, PKG.lz]} />
    </mesh>
  );
}

export function Packages() {
  return (
    <Part id="paquetes" group="paquetes">
      {PACKAGES.map((p, i) => (
        <PackageBox key={p.id} i={i} />
      ))}
      <DeliveredCopy room={1} />
      <DeliveredCopy room={2} />
      {PACKAGES.map((p, i) => (
        <ReviewCopy key={`review-${p.id}`} i={i} />
      ))}
    </Part>
  );
}
