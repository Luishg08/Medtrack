// Physical layout of the MEDTRACK 360 prototype (1 unit ≈ 5 cm).
// Plain numbers only: shared by the simulation (no three.js) and the 3D scene.

export const BELT = {
  xMin: -6.2,
  xMax: 6.2,
  top: 1.6,
  width: 1.5,
  rollerR: 0.3,
  rollerY: 1.3,
} as const;

export const PLATE_Z = 0.95; // acrylic side plates (front +, back -)
export const LEG_Z = 1.12;
export const LEGS_X = [-6.6, -1.6, 1.9, 6.6] as const;

export const BASE = { xMin: -8, xMax: 8.4, zMin: -3.6, zMax: 5.2, thickness: 0.18 } as const;

export const PKG = { lx: 1.4, ly: 0.8, lz: 0.9 } as const;
export const PKG_Y = BELT.top + PKG.ly / 2;

// Feed / identification station, off the belt: RFID + temperature check
// happen here before servo 1 pushes the package onto the belt.
export const FEED = { x: -4.9, z: -1.55, stagingX: -6.6 } as const;
export const RFID_X = FEED.x;

// Ultrasonic sensor sits at the end of the belt, just before the diversion gates.
export const US_X = 2.6;
export const GATES_X = [3.3, 5.2] as const; // room 1, room 2
export const DIVERT_Z = 1.2;

export const CHUTE = { zStart: 0.97, zEnd: 2.6, yStart: 1.58, yEnd: 0.55, width: 1.6 } as const;
export const BIN = { zMin: 2.6, zMax: 3.9, height: 0.75, floor: 0.08 } as const;

// Review box beyond the end of the belt: rejected packages fall here and the
// buzzer is triggered. The belt has no speed control, so the package keeps
// moving straight until it leaves the belt.
export const REVIEW = { x: 7.15, z: 0, w: 1.35, d: 1.5, h: 0.9, floor: 0.08 } as const;

export const BELT_SPEED = 1.3; // units / s (fixed: the DC motor has no controller)

// Protoboard (830 points) lying on the base, in front of the belt.
export const BB = { x: -3.0, z: 3.3, lx: 4.4, lz: 1.4, h: 0.18 } as const;
export const BB_PITCH = 0.068;
export const BB_COLS = 60;

export const DHT11_POS = [-1.6, 1.15, LEG_Z + 0.24] as const;
export const IR1_POS = [GATES_X[0], 0.85, BIN.zMin + 0.08] as const;
export const IR2_POS = [GATES_X[1], 0.85, BIN.zMin + 0.08] as const;

// Human-machine interface devices:
// Traceability screen mounted at the back of the conveyor belt (-z), overlooking the line.
export const TRACE_DISPLAY_POS = [0.15, 0, -2.55] as const;
export const ORDER_TERMINAL_POS = [4.7, 0, 4.55] as const;
