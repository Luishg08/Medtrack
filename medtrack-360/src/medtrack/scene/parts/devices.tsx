import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { controls, engine } from "../../engine";
import { ORDER_TERMINAL_POS, TRACE_DISPLAY_POS } from "../../layout";
import { packageFor, PACKAGES, STAGES } from "../../sim/simulation";
import { Box, Cyl, Extrusion, M, Part } from "../common";

const SANS = "'Segoe UI', sans-serif";
const MONO = "monospace";

/** Canvas-backed screen: redrawn a few times per second with live data. */
function useScreenTexture(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return c;
  }, [w, h]);
  const texture = useMemo(() => {
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }, [canvas]);
  const last = useRef(-1);
  useFrame((state) => {
    const now = state.clock.elapsedTime;
    if (now - last.current < 0.15) return;
    last.current = now;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    draw(ctx);
    texture.needsUpdate = true;
  });
  return texture;
}

function tile(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  label: string,
  value: string,
  color: string,
) {
  ctx.fillStyle = "#0d161c";
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = "#1f323d";
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
  ctx.fillStyle = color;
  ctx.fillRect(x, y, 4, h);
  ctx.textAlign = "left";
  ctx.font = `600 13px ${MONO}`;
  ctx.fillStyle = "#7b93a4";
  ctx.fillText(label, x + 16, y + 22);
  ctx.font = `bold 22px ${SANS}`;
  ctx.fillStyle = color;
  ctx.fillText(value, x + 16, y + 48);
}

function drawTrace(ctx: CanvasRenderingContext2D) {
  const { sim, pose, live, mode } = engine;
  const isLive = mode === "live";
  const pkg = packageFor(pose.pkgIndex);
  const active = isLive ? live.visible : sim.status !== "idle";
  const isPaused = isLive ? !live.enabled || live.paused : sim.status === "paused";
  const stage = STAGES.find((s) => pose.stages[s.id] === "active");
  const doneCount = STAGES.filter((s) => pose.stages[s.id] === "done").length;
  const v = pose.validation;
  const temp = isLive
    ? (live.temp ?? live.env?.temperature ?? null)
    : (v?.temp ?? sim.dht?.temperature ?? null);
  const delivered = isLive ? live.delivered : sim.delivered;
  const rejectedCount = isLive ? live.review : sim.rejected;
  const pkgTitle = isLive
    ? live.visible
      ? (live.medication ?? "Paquete en banda")
      : "Sin lote activo en banda"
    : active
      ? `${pkg.id} · ${pkg.name}`
      : "Sin lote activo en banda";
  const uidText = isLive ? (live.tag ?? "---") : pkg.uid;

  ctx.fillStyle = "#070c10";
  ctx.fillRect(0, 0, 768, 432);
  ctx.fillStyle = "#0e1921";
  ctx.fillRect(0, 0, 768, 66);
  ctx.fillStyle = isPaused ? "#f59e0b" : "#14c990";
  ctx.fillRect(0, 63, 768, 3);

  // Header status dot
  ctx.beginPath();
  ctx.arc(32, 33, 7, 0, Math.PI * 2);
  ctx.fillStyle = isPaused ? "#f59e0b" : !active ? "#607382" : "#14c990";
  ctx.fill();

  ctx.textAlign = "left";
  ctx.font = `bold 26px ${SANS}`;
  ctx.fillStyle = "#f1f5f4";
  ctx.fillText("PANTALLA DE TRAZABILIDAD · MEDTRACK 360", 50, 42);

  ctx.textAlign = "right";
  ctx.font = `bold 16px ${MONO}`;
  ctx.fillStyle = isPaused ? "#f59e0b" : active ? "#14c990" : "#7b93a4";
  ctx.fillText(
    isPaused
      ? "EN PAUSA"
      : isLive
        ? live.connected
          ? "EN VIVO"
          : "SIN CONEXIÓN"
        : !active
          ? "EN ESPERA"
          : `CICLO #${sim.cycle + 1}`,
    740,
    40,
  );

  // Active package banner
  ctx.fillStyle = "#0c151c";
  ctx.fillRect(24, 82, 720, 56);
  ctx.strokeStyle = "#1d313d";
  ctx.lineWidth = 2;
  ctx.strokeRect(24, 82, 720, 56);

  ctx.textAlign = "left";
  ctx.font = `bold 22px ${SANS}`;
  ctx.fillStyle = "#f1f5f4";
  ctx.fillText(pkgTitle, 40, 117);

  ctx.textAlign = "right";
  ctx.font = `15px ${MONO}`;
  ctx.fillStyle = "#8aa2b2";
  ctx.fillText(
    active ? `UID ${uidText} · ${doneCount}/${STAGES.length} ETAPAS` : "ESPERANDO LECTURA RFID",
    726,
    116,
  );

  const stageText = !active ? "--" : stage ? stage.label : "Ciclo completado";
  const irRevText =
    pose.buzzer > 0.1
      ? "REVISIÓN: BUZZER"
      : pose.countdown > 0.05
        ? `REVISIÓN: ${Math.ceil(pose.countdown)}s`
        : pose.ir[0] > 0.1
          ? "IR H01: CONFIRMADO"
          : pose.ir[1] > 0.1
            ? "IR H02: CONFIRMADO"
            : "EN ESPERA";
  const irRevColor =
    pose.buzzer > 0.1 || pose.countdown > 0.05
      ? "#ef4444"
      : pose.ir[0] > 0.1 || pose.ir[1] > 0.1
        ? "#14c990"
        : "#f59e0b";
  const tempText = temp === null ? "--" : `${temp} °C`;
  const notRequested = v?.reason === "NOT_REQUESTED" || v?.requestedOk === false;
  const resultText =
    v === null ? "PENDIENTE" : v.ok ? "APROBADO" : notRequested ? "NO SOLICITADO" : "RECHAZADO";
  const resultColor = v === null ? "#8aa2b2" : v.ok ? "#14c990" : "#ef4444";

  const y0 = 154;
  tile(ctx, 24, y0, 352, 82, "ETAPA OPERATIVA", stageText, "#38bdf8");
  tile(ctx, 392, y0, 352, 82, "SENSORES IR / REVISIÓN", irRevText, irRevColor);
  tile(ctx, 24, y0 + 96, 352, 82, "TEMPERATURA (DHT11)", tempText, "#fb923c");
  tile(ctx, 392, y0 + 96, 352, 82, "ESTADO DE VALIDACIÓN", resultText, resultColor);

  // Progress bar across bottom
  const pct = Math.max(0, Math.min(1, doneCount / STAGES.length));
  ctx.fillStyle = "#12202a";
  ctx.fillRect(24, 350, 720, 12);
  ctx.fillStyle = v && !v.ok ? "#ef4444" : "#14c990";
  ctx.fillRect(24, 350, Math.round(720 * pct), 12);

  const dest =
    v === null
      ? "POR ASIGNAR"
      : v.ok && pose.room
        ? `HABITACIÓN 0${pose.room}`
        : v.ok
          ? "--"
          : "CAJA DE REVISIÓN";
  ctx.font = `600 15px ${MONO}`;
  ctx.fillStyle = "#7b93a4";
  ctx.textAlign = "left";
  ctx.fillText("DESTINO:", 24, 402);
  ctx.font = `bold 24px ${SANS}`;
  ctx.fillStyle = v && !v.ok ? "#ef4444" : "#14c990";
  ctx.fillText(dest, 112, 403);

  ctx.textAlign = "right";
  ctx.font = `bold 16px ${MONO}`;
  ctx.fillStyle = "#9fb3c2";
  ctx.fillText(
    `H01: ${delivered[0]}  ·  H02: ${delivered[1]}  ·  RECHAZOS: ${rejectedCount}`,
    744,
    401,
  );
}

function drawTerminal(ctx: CanvasRenderingContext2D) {
  const { sim } = engine;
  const active = sim.status !== "idle";

  ctx.fillStyle = "#05101d";
  ctx.fillRect(0, 0, 512, 288);
  ctx.fillStyle = "#102a44";
  ctx.fillRect(0, 0, 512, 48);
  ctx.fillStyle = "#f0a530";
  ctx.fillRect(0, 46, 512, 3);

  ctx.textAlign = "left";
  ctx.font = `bold 21px ${SANS}`;
  ctx.fillStyle = "#e8f4ff";
  ctx.fillText("TERMINAL DE PEDIDOS", 20, 33);

  ctx.textAlign = "right";
  ctx.font = `13px ${MONO}`;
  ctx.fillStyle = "#8fb8d8";
  ctx.fillText(active ? "EN LÍNEA" : "DISPONIBLE", 492, 31);

  PACKAGES.forEach((p, i) => {
    const y = 55 + i * 48;
    const queued = sim.requested === i;
    const current = active && engine.pose.pkgIndex === i;
    ctx.fillStyle = queued ? "#163a2e" : "#0b1d30";
    ctx.fillRect(20, y, 472, 42);
    ctx.strokeStyle = queued ? "#39d98a" : p.color;
    ctx.lineWidth = 2;
    ctx.strokeRect(21, y + 1, 470, 40);

    ctx.fillStyle = p.color;
    ctx.fillRect(21, y + 1, 6, 40);

    ctx.textAlign = "left";
    ctx.font = `bold 15px ${SANS}`;
    ctx.fillStyle = "#e8f4ff";
    ctx.fillText(`${p.name} (${p.colorName})`, 34, y + 18);
    ctx.font = `12px ${MONO}`;
    ctx.fillStyle = "#7fa4c4";
    ctx.fillText(`${p.uid} · HAB 0${p.room}`, 34, y + 34);

    ctx.textAlign = "right";
    ctx.font = `bold 12px ${MONO}`;
    ctx.fillStyle = queued ? "#39d98a" : current ? "#f0a530" : "#4fe3ff";
    ctx.fillText(queued ? "EN COLA" : current ? "EN PROCESO" : "PEDIR", 478, y + 26);
  });

  ctx.textAlign = "center";
  ctx.font = `bold 15px ${SANS}`;
  ctx.fillStyle = "#4fe3ff";
  ctx.fillText("TOCA UN MEDICAMENTO PARA SOLICITARLO", 256, 268);
}

export function TraceabilityDisplay() {
  const screen = useScreenTexture(768, 432, drawTrace);
  const screenMat = useMemo(
    () => new THREE.MeshBasicMaterial({ map: screen, toneMapped: false }),
    [screen],
  );
  const frame = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#0f171e", roughness: 0.38, metalness: 0.45 }),
    [],
  );
  const accentTrim = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: "#14c990",
        emissive: "#0d9f70",
        emissiveIntensity: 0.45,
        roughness: 0.3,
      }),
    [],
  );
  return (
    <Part id="pantalla" group="interfaz">
      <group position={[TRACE_DISPLAY_POS[0], 0, TRACE_DISPLAY_POS[2]]}>
        {/* Heavy industrial base plate at the back of the conveyor */}
        <Box size={[2.2, 0.08, 0.72]} position={[0, 0.04, 0]} material={M.blackPlastic} />
        {/* Dual vertical aluminum extrusion columns */}
        <Extrusion from={[-0.78, 0.06, 0]} to={[-0.78, 2.75, 0]} size={0.13} />
        <Extrusion from={[0.78, 0.06, 0]} to={[0.78, 2.75, 0]} size={0.13} />
        <Extrusion from={[-0.78, 1.85, 0]} to={[0.78, 1.85, 0]} size={0.11} />
        {/* Elevated panoramic traceability monitor overlooking the belt */}
        <group position={[0, 3.35, 0.06]} rotation={[0.08, 0, 0]}>
          <Box size={[3.45, 2.02, 0.16]} material={frame} />
          <Box size={[3.47, 0.05, 0.17]} position={[0, 1.01, 0]} material={accentTrim} />
          <mesh position={[0, 0, 0.085]} material={screenMat}>
            <planeGeometry args={[3.22, 1.81]} />
          </mesh>
          <Box size={[0.92, 0.06, 0.05]} position={[0, -1.04, 0.08]} material={M.darkAluminum} />
        </group>
      </group>
    </Part>
  );
}

export function OrderTerminal() {
  const screen = useScreenTexture(512, 288, drawTerminal);
  const screenMat = useMemo(
    () => new THREE.MeshBasicMaterial({ map: screen, toneMapped: false }),
    [screen],
  );
  const frame = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#121b27", roughness: 0.45, metalness: 0.35 }),
    [],
  );
  const button = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: "#2fa84f",
        emissive: "#1c6b32",
        emissiveIntensity: 0.6,
        roughness: 0.4,
      }),
    [],
  );
  return (
    <Part id="terminal" group="interfaz">
      <group position={[ORDER_TERMINAL_POS[0], 0, ORDER_TERMINAL_POS[2]]}>
        <Box size={[0.98, 0.1, 0.64]} position={[0, 0.05, 0]} material={M.blackPlastic} />
        <Box size={[0.72, 0.86, 0.46]} position={[0, 0.52, 0]} material={frame} />
        <Cyl r={0.11} h={0.06} position={[0, 0.42, 0.24]} axis="z" material={button} />
        <group position={[0, 1.34, 0.02]} rotation={[-0.2, 0, 0]}>
          <Box size={[1.16, 1.0, 0.16]} material={frame} />
          <mesh position={[0, 0, 0.085]} material={screenMat}>
            <planeGeometry args={[1.02, 0.86]} />
          </mesh>
          {PACKAGES.map((p, i) => (
            <mesh
              key={p.id}
              position={[0, 0.215 - i * 0.145, 0.09]}
              onClick={(e) => {
                e.stopPropagation();
                controls.request(i);
              }}
              onPointerOver={(e) => {
                e.stopPropagation();
                document.body.style.cursor = "pointer";
              }}
              onPointerOut={() => {
                document.body.style.cursor = "auto";
              }}
            >
              <planeGeometry args={[0.97, 0.125]} />
              <meshBasicMaterial transparent opacity={0} depthWrite={false} />
            </mesh>
          ))}
        </group>
      </group>
    </Part>
  );
}
