// World-space anchor points (pins, holes, pivots) shared by parts and wiring.
import * as THREE from "three";
import { BB, BB_COLS, DHT11_POS, FEED, IR1_POS, IR2_POS, US_X } from "../layout";

export const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export interface Pin {
  pos: THREE.Vector3;
  dir: THREE.Vector3; // direction the connector body points away from the pin
}

// ---- protoboard ----
export const colX = (c: number) =>
  BB.x - BB.lx / 2 + (BB.lx * 93) / 2048 + (c * BB.lx * 1862) / 2048 / (BB_COLS - 1);
export const tyZ = (ty: number) => BB.z - BB.lz / 2 + (ty / 660) * BB.lz;
export const ROW = {
  A: 154,
  B: 186,
  C: 218,
  D: 250,
  E: 282,
  F: 378,
  G: 410,
  H: 442,
  I: 474,
  J: 506,
} as const;
export const RAIL = { backPlus: 40, backMinus: 72, frontMinus: 588, frontPlus: 620 } as const;
const UP = V(0, 1, 0);
export const hole = (col: number, ty: number): Pin => ({
  pos: V(colX(col), BB.h, tyZ(ty)),
  dir: UP.clone(),
});

// ESP32 straddles the protoboard: pins in rows B and I, columns ESP_COL0..+14.
export const ESP_COL0 = 4;
export const ESP_PINS = 15;
export const espBack = (i: number) => hole(ESP_COL0 + i, ROW.A);
export const espFront = (i: number) => hole(ESP_COL0 + i, ROW.J);
export const ESP_CENTER = V(
  (colX(ESP_COL0) + colX(ESP_COL0 + ESP_PINS - 1)) / 2,
  BB.h,
  (tyZ(ROW.B) + tyZ(ROW.I)) / 2,
);

// ---- RC522 (over the identification station, facing down at the package) ----
export const RC522 = { pos: V(FEED.x, 2.9, FEED.z), rotX: 1.2 };
const rcEuler = new THREE.Euler(RC522.rotX, 0, 0);
export const rc522Pin = (i: number): Pin => ({
  pos: V(-0.35 + i * 0.1, -0.34, -0.1)
    .applyEuler(rcEuler)
    .add(RC522.pos),
  dir: V(0, 0, -1).applyEuler(rcEuler),
});
export const RC522_PINS = ["SDA", "SCK", "MOSI", "MISO", "IRQ", "GND", "RST", "3.3V"] as const;

// ---- HC-SR04 (faces the belt from the back side) ----
export const HCSR = { pos: V(US_X, 2.05, -1.12) };
export const hcPin = (i: number): Pin => ({
  pos: V(-0.1125 + i * 0.075, -0.2 - 0.08, 0).add(HCSR.pos),
  dir: V(0, -1, 0),
});

// ---- DHT11 module (on the front leg) ----
export const DHT = { pos: V(...DHT11_POS) };
export const DHT_PCB_H = 0.9;
export const dhtPin = (i: number): Pin => ({
  pos: V(-0.1 + i * 0.1, -DHT_PCB_H / 2 - 0.08, 0).add(DHT.pos),
  dir: V(0, -1, 0),
});

// ---- IR sensors (mounted at Room 1 and Room 2 boxes, GPIO 34 and GPIO 35) ----
export const IR1 = { pos: V(...IR1_POS) };
export const IR2 = { pos: V(...IR2_POS) };
export const irPin = (room: 1 | 2, i: number): Pin => ({
  pos: V(-0.1 + i * 0.1, -0.26, -0.05).add(room === 1 ? IR1.pos : IR2.pos),
  dir: V(0, -1, 0),
});

// ---- servos ----
export interface ServoSpec {
  id: "servo1" | "servo2" | "servo3";
  pivot: THREE.Vector3;
  len: number;
  sweep: number; // radians toward +z
}
export const SERVOS: ServoSpec[] = [
  { id: "servo1", pivot: V(-5.4, 1.95, -2.3), len: 1.5, sweep: 1.15 },
  { id: "servo2", pivot: V(2.25, 2.0, -1.45), len: 1.75, sweep: 1.05 },
  { id: "servo3", pivot: V(4.15, 2.0, -1.45), len: 1.85, sweep: 1.05 },
];
export const servoCable = (k: number, wire: number): Pin => {
  const pivot = SERVOS[k]?.pivot ?? V(0, 0, 0);
  return { pos: pivot.clone().add(V(-0.62, -0.7, -0.06 + wire * 0.06)), dir: V(-1, 0, 0) };
};

// ---- DC motor (head roller, back side, +x end) ----
export const MOTOR = { x: 6.2, y: 1.3 };
export const motorTerminal = (i: number): Pin => ({
  pos: V(MOTOR.x - 0.08 + i * 0.16, MOTOR.y, -2.27),
  dir: V(0, 0, -1),
});

// ---- power ----
export const SUPPLY5V = V(0.25, 0, 4.55);
export const supplyTerminal = (i: number): Pin => ({
  pos: V(SUPPLY5V.x - 0.1 + i * 0.2, 0.32, SUPPLY5V.z - 0.25),
  dir: UP.clone(),
});
export const BATTERY = V(6.4, 0, -2.95);
export const batteryTerminal = (i: number): Pin => ({
  pos: V(BATTERY.x - 0.75, 0.22, BATTERY.z - 0.12 + i * 0.24),
  dir: V(-1, 0, 0),
});

// ---- protoboard component placement ----
export const BUZZER = { colPlus: 26, colMinus: 29, row: ROW.H };
export const LEDS = [0, 1, 2].map((k) => ({ anode: 34 + k * 5, cathode: 35 + k * 5, row: ROW.H }));
export const DIVIDER = { echoCol: 22, midCol: 24 };
