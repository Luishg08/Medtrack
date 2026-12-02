import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { US_X } from "../../layout";
import {
  BUZZER,
  DIVIDER,
  LEDS,
  RAIL,
  ROW,
  V,
  batteryTerminal,
  dhtPin,
  espBack,
  espFront,
  hcPin,
  hole,
  irPin,
  motorTerminal,
  rc522Pin,
  servoCable,
  supplyTerminal,
  type Pin,
} from "../anchors";
import { Part } from "../common";

const C = {
  red: "#d93a3a",
  black: "#202022",
  blue: "#2f6fd6",
  green: "#2fa84f",
  yellow: "#e8c330",
  orange: "#e8812f",
  white: "#ececec",
  gray: "#8d949b",
  brown: "#7a4a2a",
  purple: "#8a5fd0",
};

interface WireSpec {
  color: string;
  a: Pin;
  b: Pin;
  via?: THREE.Vector3[];
  aConn?: boolean;
  bConn?: boolean;
}

const CONN = 0.15;

function wirePoints(w: WireSpec) {
  const a1 = w.a.pos.clone().addScaledVector(w.a.dir, w.aConn === false ? 0 : CONN);
  const b1 = w.b.pos.clone().addScaledVector(w.b.dir, w.bConn === false ? 0 : CONN);
  const a2 = a1.clone().addScaledVector(w.a.dir, 0.1);
  const b2 = b1.clone().addScaledVector(w.b.dir, 0.1);
  return [a1, a2, ...(w.via ?? []), b2, b1];
}

function buildWires(): WireSpec[] {
  const w: WireSpec[] = [];
  const add = (
    color: string,
    a: Pin,
    b: Pin,
    via: THREE.Vector3[] = [],
    opts: Partial<WireSpec> = {},
  ) => w.push({ color, a, b, via, ...opts });

  // ESP32 power jumpers (3.3 V and GND to the back rails, GND to the front rail)
  add(C.red, espBack(0), hole(4, RAIL.backPlus));
  add(C.black, espBack(1), hole(5, RAIL.backMinus));
  add(C.black, espFront(1), hole(5, RAIL.frontMinus));

  // RC522: SDA, SCK, MOSI, MISO, (IRQ n/c), GND, RST, 3.3V
  const rc: [number, string, Pin][] = [
    [0, C.yellow, espBack(3)],
    [1, C.orange, espBack(4)],
    [2, C.green, espBack(5)],
    [3, C.blue, espBack(6)],
    [5, C.black, hole(13, RAIL.backMinus)],
    [6, C.gray, espBack(7)],
    [7, C.red, hole(12, RAIL.backPlus)],
  ];
  for (const [i, color, to] of rc) {
    const p = rc522Pin(i).pos;
    const x = p.x;
    add(color, rc522Pin(i), to, [
      V(x, 2.55, -2.2),
      V(x, 2.25, -2.5),
      V(x, 0.08, -2.5),
      V(x, 0.05, 1.9),
      V(to.pos.x, 0.1, 2.42),
    ]);
  }

  // HC-SR04: VCC (5 V), Trig, Echo (through divider), GND
  const hcTargets: [string, Pin][] = [
    [C.red, hole(54, RAIL.frontPlus)],
    [C.purple, espBack(9)],
    [C.green, hole(DIVIDER.echoCol, ROW.A)],
    [C.black, hole(55, RAIL.frontMinus)],
  ];
  hcTargets.forEach(([color, to], i) => {
    const x = US_X - 0.11 + i * 0.075;
    const toFront = to.pos.z > 3.5;
    const tail = toFront
      ? [V(-0.62 + i * 0.03, 0.05, 2.3), V(-0.62 + i * 0.03, 0.05, 4.2), V(to.pos.x, 0.1, 4.22)]
      : [V(to.pos.x, 0.1, 2.42)];
    add(color, hcPin(i), to, [
      V(x, 1.66, -1.16),
      V(x, 1.5, -1.42),
      V(x, 0.08, -1.45),
      V(x, 0.05, 1.9),
      ...tail,
    ]);
  });
  // divider output to the ESP32 input
  add(C.green, hole(DIVIDER.midCol, ROW.A), espBack(10));

  // SENSOR DHT11: VCC (3.3 V rail), DATA (ESP32), GND
  const dhtTargets: [string, Pin][] = [
    [C.red, hole(19, RAIL.backPlus)],
    [C.white, espBack(12)],
    [C.black, hole(20, RAIL.backMinus)],
  ];
  dhtTargets.forEach(([color, to], i) => {
    const p = dhtPin(i).pos;
    add(color, dhtPin(i), to, [
      V(p.x, 0.3, p.z + 0.25),
      V((p.x + to.pos.x) / 2, 0.22, 2.2),
      V(to.pos.x, 0.25, 2.45),
    ]);
  });

  // SENSOR IR HAB. 01 (GPIO 34): VCC, OUT, GND
  const ir1Targets: [string, Pin][] = [
    [C.red, hole(42, RAIL.backPlus)],
    [C.green, espFront(9)],
    [C.black, hole(43, RAIL.backMinus)],
  ];
  ir1Targets.forEach(([color, to], i) => {
    const p = irPin(1, i).pos;
    add(color, irPin(1, i), to, [
      V(p.x, 0.12, p.z - 0.15),
      V(0.8, 0.08, 2.35 + i * 0.04),
      V(to.pos.x, 0.12, to.pos.z),
    ]);
  });

  // SENSOR IR HAB. 02 (GPIO 35): VCC, OUT, GND
  const ir2Targets: [string, Pin][] = [
    [C.red, hole(45, RAIL.backPlus)],
    [C.blue, espFront(10)],
    [C.black, hole(46, RAIL.backMinus)],
  ];
  ir2Targets.forEach(([color, to], i) => {
    const p = irPin(2, i).pos;
    add(color, irPin(2, i), to, [
      V(p.x, 0.12, p.z - 0.15),
      V(1.2, 0.08, 2.42 + i * 0.04),
      V(to.pos.x, 0.12, to.pos.z),
    ]);
  });

  // Servos: brown GND, red +5 V (external), orange signal
  const servoTargets: [number, number, number][] = [
    [1, 0, 2],
    [48, 47, 3],
    [53, 52, 4],
  ];
  servoTargets.forEach(([gnd, vcc, sig], k) => {
    const targets: [string, Pin][] = [
      [C.brown, hole(gnd, RAIL.frontMinus)],
      [C.red, hole(vcc, RAIL.frontPlus)],
      [C.orange, espFront(sig)],
    ];
    targets.forEach(([color, to], j) => {
      const start = servoCable(k, j);
      const p = start.pos;
      const off = j * 0.035;
      let via: THREE.Vector3[];
      if (k === 0) {
        via = [
          V(-6.3, 1.0, p.z),
          V(-6.35 - off, 0.05, p.z),
          V(-6.35 - off, 0.05, 1.6),
          V(-5.5 - off, 0.05, 4.25),
          V(to.pos.x, 0.08, 4.25),
        ];
      } else {
        const lane = 1.5 - k * 0.12 - off;
        const down =
          k === 1
            ? [V(p.x - 0.15, 1.0, p.z), V(lane, 0.05, p.z)]
            : [
                V(p.x - 0.15, 1.0, p.z),
                V(p.x - 0.2, 0.05, -1.62 - off),
                V(lane, 0.05, -1.62 - off),
              ];
        via = [
          ...down,
          V(lane, 0.05, 2.5),
          V(-0.55 - k * 0.1 - off, 0.05, 4.35),
          V(to.pos.x, 0.08, 4.35),
        ];
      }
      add(color, start, to, via, { aConn: false });
    });
  });

  // Buzzer and LEDs (signal from ESP32 front pins)
  add(C.orange, espFront(5), hole(BUZZER.colPlus, ROW.J));
  add(C.black, hole(BUZZER.colMinus, ROW.J), hole(BUZZER.colMinus + 1, RAIL.frontMinus));
  const ledColors = [C.green, C.yellow, C.red];
  LEDS.forEach((l, k) => add(ledColors[k] ?? C.red, espFront(6 + k), hole(l.anode, ROW.J)));

  // External 5 V supply -> front rails
  add(C.red, supplyTerminal(0), hole(57, RAIL.frontPlus), [V(0.1, 0.25, 4.1)], { aConn: false });
  add(C.black, supplyTerminal(1), hole(58, RAIL.frontMinus), [V(0.3, 0.25, 4.05)], {
    aConn: false,
  });

  // DC motor: independent battery pack, wired directly (no driver, no GPIO)
  add(C.red, batteryTerminal(0), motorTerminal(0), [V(5.45, 0.25, -3.1), V(6.0, 0.9, -2.6)], {
    aConn: false,
    bConn: false,
  });
  add(C.black, batteryTerminal(1), motorTerminal(1), [V(5.45, 0.25, -2.8), V(6.3, 0.9, -2.5)], {
    aConn: false,
    bConn: false,
  });

  return w;
}

function Connectors({ pins }: { pins: Pin[] }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    pins.forEach((p, i) => {
      q.setFromUnitVectors(up, p.dir);
      const c = p.pos.clone().addScaledVector(p.dir, CONN / 2);
      m.compose(c, q, new THREE.Vector3(1, 1, 1));
      ref.current!.setMatrixAt(i, m);
    });
    ref.current!.instanceMatrix.needsUpdate = true;
    ref.current!.computeBoundingSphere();
  }, [pins]);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, pins.length]} castShadow>
      <boxGeometry args={[0.055, CONN, 0.055]} />
      <meshStandardMaterial color="#141416" roughness={0.5} />
    </instancedMesh>
  );
}

export function Wires() {
  const { tubes, pins } = useMemo(() => {
    const specs = buildWires();
    const mats = new Map<string, THREE.MeshStandardMaterial>();
    const tubes = specs.map((s) => {
      const curve = new THREE.CatmullRomCurve3(wirePoints(s), false, "centripetal");
      const geo = new THREE.TubeGeometry(curve, 72, 0.018, 6, false);
      if (!mats.has(s.color))
        mats.set(s.color, new THREE.MeshStandardMaterial({ color: s.color, roughness: 0.45 }));
      return { geo, mat: mats.get(s.color)! };
    });
    const pins: Pin[] = [];
    specs.forEach((s) => {
      if (s.aConn !== false) pins.push(s.a);
      if (s.bConn !== false) pins.push(s.b);
    });
    return { tubes, pins };
  }, []);
  return (
    <Part id="dupont" group="cableado">
      {tubes.map((t, i) => (
        <mesh key={i} geometry={t.geo} material={t.mat} castShadow />
      ))}
      <Connectors pins={pins} />
    </Part>
  );
}
