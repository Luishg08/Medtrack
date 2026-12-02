// Canvas-drawn textures (created lazily in the browser, cached).
import * as THREE from "three";
import { BB_COLS } from "../layout";

const cache = new Map<string, THREE.CanvasTexture>();

function tex(
  key: string,
  w: number,
  h: number,
  draw: (c: CanvasRenderingContext2D) => void,
  repeat?: [number, number],
) {
  const hit = cache.get(key);
  if (hit) return hit;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  draw(ctx);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
  }
  cache.set(key, t);
  return t;
}

export const plywoodTexture = () =>
  tex("plywood", 1024, 512, (c) => {
    c.fillStyle = "#c79a64";
    c.fillRect(0, 0, 1024, 512);
    for (let i = 0; i < 260; i++) {
      const y = Math.random() * 512;
      c.strokeStyle = `rgba(${110 + Math.random() * 40},${70 + Math.random() * 25},35,${0.08 + Math.random() * 0.12})`;
      c.lineWidth = 1 + Math.random() * 3;
      c.beginPath();
      c.moveTo(0, y);
      for (let x = 0; x <= 1024; x += 64) c.lineTo(x, y + Math.sin(x * 0.01 + i) * 4);
      c.stroke();
    }
  });

export const beltTexture = () =>
  tex(
    "belt",
    256,
    128,
    (c) => {
      c.fillStyle = "#161718";
      c.fillRect(0, 0, 256, 128);
      for (let x = 0; x < 256; x += 16) {
        c.fillStyle = "#222426";
        c.fillRect(x, 0, 6, 128);
      }
      for (let i = 0; i < 400; i++) {
        c.fillStyle = `rgba(255,255,255,${Math.random() * 0.03})`;
        c.fillRect(Math.random() * 256, Math.random() * 128, 2, 2);
      }
    },
    [12, 1],
  );

export const breadboardTexture = () =>
  tex("breadboard", 2048, 660, (c) => {
    const W = 2048;
    const H = 660;
    c.fillStyle = "#f1efe8";
    c.fillRect(0, 0, W, H);
    const pitch = (W - 2 * 93) / (BB_COLS - 1);
    const hole = (x: number, y: number) => {
      c.fillStyle = "#3a3a38";
      c.fillRect(x - 6, y - 6, 12, 12);
    };
    // rails
    const railY = [40, 72, H - 72, H - 40];
    c.fillStyle = "#d63b3b";
    c.fillRect(60, 18, W - 120, 5);
    c.fillRect(60, H - 23, W - 120, 5);
    c.fillStyle = "#2f62c9";
    c.fillRect(60, 92, W - 120, 5);
    c.fillRect(60, H - 97, W - 120, 5);
    for (const y of railY)
      for (let i = 0; i < BB_COLS; i++) if (i % 6 !== 5) hole(93 + i * pitch, y);
    // terminal strips
    const rowsTop = [150, 182, 214, 246, 278].map((v) => v + 4);
    const rowsBot = rowsTop.map((v) => H - v);
    for (const y of [...rowsTop, ...rowsBot])
      for (let i = 0; i < BB_COLS; i++) hole(93 + i * pitch, y);
    c.fillStyle = "#dcd9d0";
    c.fillRect(0, H / 2 - 14, W, 28);
    c.fillStyle = "#9b9890";
    c.font = "bold 20px monospace";
    for (let i = 0; i < BB_COLS; i += 5) c.fillText(String(i + 1), 85 + i * pitch, 130);
  });

export const rfidAntennaTexture = () =>
  tex("rc522", 512, 340, (c) => {
    c.fillStyle = "#1b4fa8";
    c.fillRect(0, 0, 512, 340);
    // copper spiral antenna (rounded rectangle loops)
    c.strokeStyle = "#e8b04a";
    c.lineWidth = 7;
    for (let i = 0; i < 5; i++) {
      const m = 22 + i * 15;
      const w = 300 - i * 30;
      const h = 290 - i * 30;
      c.beginPath();
      c.roundRect(m, m, w, h, 26);
      c.stroke();
    }
    c.fillStyle = "#e8b04a";
    c.fillRect(300, 150, 70, 10);
    // silkscreen
    c.fillStyle = "#f4f4f4";
    c.font = "bold 22px sans-serif";
    c.fillText("RFID-RC522", 360, 40);
    c.font = "14px monospace";
    ["SDA", "SCK", "MOSI", "MISO", "IRQ", "GND", "RST", "3.3V"].forEach((p, i) =>
      c.fillText(p, 110 + i * 46 - 18, 328),
    );
  });

export const sonarFaceTexture = () =>
  tex("sonar", 128, 128, (c) => {
    c.fillStyle = "#c9ccd0";
    c.fillRect(0, 0, 128, 128);
    c.fillStyle = "#202224";
    c.beginPath();
    c.arc(64, 64, 52, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = "#4a4d50";
    c.lineWidth = 2;
    for (let i = -48; i <= 48; i += 8) {
      c.beginPath();
      c.moveTo(i + 64, 12);
      c.lineTo(i + 64, 116);
      c.stroke();
      c.beginPath();
      c.moveTo(12, i + 64);
      c.lineTo(116, i + 64);
      c.stroke();
    }
  });

export const pcbTexture = (key: string, base: string, label: string, sub = "") =>
  tex(`pcb-${key}`, 256, 160, (c) => {
    c.fillStyle = base;
    c.fillRect(0, 0, 256, 160);
    c.strokeStyle = "rgba(255,255,255,0.12)";
    c.lineWidth = 3;
    for (let i = 0; i < 9; i++) {
      c.beginPath();
      c.moveTo(20 + i * 24, 20);
      c.lineTo(20 + i * 24, 70 + (i % 3) * 14);
      c.lineTo(60 + i * 18, 120);
      c.stroke();
    }
    c.fillStyle = "#f1f1f1";
    c.font = "bold 26px sans-serif";
    c.fillText(label, 14, 146);
    if (sub) {
      c.font = "14px monospace";
      c.fillText(sub, 150, 24);
    }
  });

export const shieldTexture = () =>
  tex("shield", 256, 200, (c) => {
    const g = c.createLinearGradient(0, 0, 256, 200);
    g.addColorStop(0, "#d9dde1");
    g.addColorStop(1, "#a9afb5");
    c.fillStyle = g;
    c.fillRect(0, 0, 256, 200);
    c.fillStyle = "#3b3f44";
    c.font = "bold 24px sans-serif";
    c.fillText("ESP-WROOM-32", 30, 80);
    c.font = "15px monospace";
    c.fillText("Wi-Fi + BT", 30, 110);
    c.strokeStyle = "#3b3f44";
    c.strokeRect(30, 130, 40, 40);
  });

export const antennaTraceTexture = () =>
  tex("esp-ant", 128, 128, (c) => {
    c.fillStyle = "#151515";
    c.fillRect(0, 0, 128, 128);
    c.strokeStyle = "#c79a3d";
    c.lineWidth = 6;
    c.beginPath();
    c.moveTo(10, 110);
    for (let i = 0; i < 6; i++) {
      const x = 14 + i * 18;
      c.lineTo(x, 20);
      c.lineTo(x + 9, 20);
      c.lineTo(x + 9, 100);
      c.lineTo(x + 18, 100);
    }
    c.stroke();
  });

export interface LabelSpec {
  id: string;
  name: string;
  accent: string;
}

export const packageLabelTexture = (p: LabelSpec) =>
  tex(`pkg-${p.id}`, 512, 300, (c) => {
    c.fillStyle = "#f7f8fa";
    c.fillRect(0, 0, 512, 300);
    c.fillStyle = p.accent;
    c.fillRect(0, 0, 512, 56);
    c.fillStyle = "#ffffff";
    c.font = "bold 30px sans-serif";
    c.fillText("MEDTRACK 360", 20, 39);
    c.fillStyle = "#0f1a2c";
    c.font = "bold 64px monospace";
    c.fillText(p.id, 20, 132);
    c.font = "28px sans-serif";
    c.fillText(p.name, 20, 176);
    for (let i = 0; i < 52; i++) {
      const w = i % 3 === 0 ? 5 : 2;
      c.fillRect(20 + i * 8.5, 202, w, 70);
    }
    c.font = "bold 24px monospace";
    c.fillText("Rx", 470, 270);
  });

export const packageTopTexture = (p: LabelSpec) =>
  tex(`pkgtop-${p.id}`, 256, 180, (c) => {
    c.fillStyle = "#eef1f5";
    c.fillRect(0, 0, 256, 180);
    c.fillStyle = p.accent;
    c.fillRect(0, 0, 18, 180);
    c.fillStyle = "#1a2433";
    c.font = "bold 30px monospace";
    c.fillText(p.id, 40, 100);
  });

export const rfidCardTexture = () =>
  tex("card", 512, 320, (c) => {
    c.fillStyle = "#fbfbfb";
    c.fillRect(0, 0, 512, 320);
    c.strokeStyle = "rgba(180,140,60,0.25)";
    c.lineWidth = 4;
    for (let i = 0; i < 4; i++) {
      c.beginPath();
      c.roundRect(24 + i * 12, 24 + i * 12, 464 - i * 24, 272 - i * 24, 18);
      c.stroke();
    }
    c.fillStyle = "#1f2a3a";
    c.font = "bold 46px sans-serif";
    c.fillText("RFID", 190, 150);
    c.font = "24px monospace";
    c.fillText("13.56 MHz · UID D6 90 16 9E", 68, 200);
  });

export const roomSignTexture = (room: 1 | 2, color: string) =>
  tex(`room-${room}`, 512, 160, (c) => {
    c.fillStyle = "#0e1726";
    c.fillRect(0, 0, 512, 160);
    c.fillStyle = color;
    c.fillRect(0, 0, 512, 14);
    c.fillRect(0, 146, 512, 14);
    c.fillStyle = "#ffffff";
    c.font = "bold 56px sans-serif";
    c.textAlign = "center";
    c.fillText(`HABITACIÓN 0${room}`, 256, 98);
    c.font = "22px monospace";
    c.fillStyle = color;
    c.fillText(room === 1 ? "SERVO 2" : "SERVO 3", 256, 132);
  });

export const reviewSignTexture = () =>
  tex("review", 512, 160, (c) => {
    c.fillStyle = "#2a0d0d";
    c.fillRect(0, 0, 512, 160);
    c.fillStyle = "#ff5a4f";
    c.fillRect(0, 0, 512, 14);
    c.fillRect(0, 146, 512, 14);
    c.fillStyle = "#ffffff";
    c.font = "bold 52px sans-serif";
    c.textAlign = "center";
    c.fillText("REVISIÓN", 256, 96);
    c.font = "22px monospace";
    c.fillStyle = "#ffb4a8";
    c.fillText("BUZZER", 256, 132);
  });

export const resistorBandsTexture = (key: string, bands: string[]) =>
  tex(`res-${key}`, 128, 32, (c) => {
    c.fillStyle = "#d8c49a";
    c.fillRect(0, 0, 128, 32);
    bands.forEach((b, i) => {
      c.fillStyle = b;
      c.fillRect(24 + i * 20, 0, 10, 32);
    });
  });

export const servoStickerTexture = () =>
  tex("servo", 256, 128, (c) => {
    c.fillStyle = "#1c1d20";
    c.fillRect(0, 0, 256, 128);
    c.fillStyle = "#2f7de1";
    c.fillRect(12, 30, 232, 68);
    c.fillStyle = "#ffffff";
    c.font = "bold 40px sans-serif";
    c.fillText("SERVO", 62, 78);
  });

export const extrusionTexture = () =>
  tex(
    "extrusion",
    64,
    64,
    (c) => {
      c.fillStyle = "#b7bec6";
      c.fillRect(0, 0, 64, 64);
      c.fillStyle = "#4c535b";
      c.fillRect(26, 0, 12, 64);
      c.fillStyle = "rgba(255,255,255,0.35)";
      c.fillRect(22, 0, 3, 64);
      c.fillRect(39, 0, 3, 64);
    },
    [1, 1],
  );
