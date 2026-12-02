import { describe, expect, it } from "vitest";
import { COMPONENTS, IO_GROUPS } from "../inventory";
import { BELT, FEED, GATES_X, REVIEW, US_X } from "../layout";
import { DHT_PERIOD, dhtReading } from "./dht11";
import {
  createSim,
  makePlan,
  packageFor,
  poseAt,
  roomForTag,
  STAGES,
  start,
  step,
  timeline,
  validate,
} from "./simulation";

function run(seconds: number) {
  const s = createSim();
  start(s);
  for (let i = 0; i < seconds * 30; i++) step(s, 1 / 30);
  return s;
}

describe("inventory", () => {
  it("has exactly one DHT11 sensor named SENSOR DHT11", () => {
    const dht = COMPONENTS.filter((c) => c.id.includes("dht"));
    expect(dht).toHaveLength(1);
    expect(dht[0]?.name).toBe("SENSOR DHT11");
    expect(dht[0]?.qty).toBe(1);
  });

  it("excludes HX711, load cell and PIR motion sensor, and includes 2 IR sensors (ir1, ir2)", () => {
    expect(COMPONENTS.find((c) => c.id === "hx711")).toBeUndefined();
    expect(COMPONENTS.find((c) => c.id === "celda")).toBeUndefined();
    expect(COMPONENTS.find((c) => c.id === "pir")).toBeUndefined();
    expect(COMPONENTS.find((c) => c.id === "ir1")?.name).toBe("SENSOR INFRARROJO HAB. 01");
    expect(COMPONENTS.find((c) => c.id === "ir2")?.name).toBe("SENSOR INFRARROJO HAB. 02");
    expect(IO_GROUPS.entradas.ids).toContain("ir1");
    expect(IO_GROUPS.entradas.ids).toContain("ir2");
    expect(IO_GROUPS.entradas.ids).not.toContain("pir");
  });

  it("keeps exactly three servos, one RFID reader and one ESP32", () => {
    expect(COMPONENTS.filter((c) => c.id.startsWith("servo"))).toHaveLength(3);
    expect(COMPONENTS.filter((c) => c.id === "rc522")).toHaveLength(1);
    expect(COMPONENTS.filter((c) => c.id === "esp32")).toHaveLength(1);
  });

  it("includes the traceability display and the order terminal", () => {
    expect(COMPONENTS.filter((c) => c.id === "pantalla")).toHaveLength(1);
    expect(COMPONENTS.filter((c) => c.id === "terminal")).toHaveLength(1);
  });
});

describe("process flow", () => {
  it("identifies, measures temperature and validates before the belt, then feeds the belt", () => {
    expect(STAGES.map((s) => s.id)).toEqual([
      "rfid",
      "temperatura",
      "validacion",
      "alimentacion",
      "ultrasonico",
      "clasificacion",
      "entrega",
    ]);
    const plan = makePlan(0, 0, 22);
    const tl = timeline(plan);
    const measuring = poseAt(plan, tl.tempStart + 0.1, true);
    expect(measuring.pkg.x).toBe(FEED.x);
    expect(measuring.pkg.z).toBe(FEED.z);
    const pushed = poseAt(plan, tl.pushEnd + 0.5, true);
    expect(pushed.pkg.x).toBeGreaterThan(FEED.x);
  });

  it("places the ultrasonic sensor at the end of the belt, before the gates", () => {
    expect(US_X).toBeGreaterThan(FEED.x);
    expect(US_X).toBeLessThan(GATES_X[0] ?? US_X);
    const tl = timeline(makePlan(0, 0, 22));
    expect(tl.usAt).toBeLessThan(tl.divertStart ?? Infinity);
  });
});

describe("validation against the medicine database (temperature + active request)", () => {
  it("sends the RFID card to room 1 and the keyfob to room 2", () => {
    expect(roomForTag("card")).toBe(1);
    expect(roomForTag("keyfob")).toBe(2);
    expect(packageFor(0).room).toBe(1);
    expect(packageFor(1).room).toBe(2);
  });

  it("accepts a package whose temperature matches the record and triggers the room IR sensor on delivery", () => {
    const plan = makePlan(0, 0, 22);
    expect(plan.validation.tempOk).toBe(true);
    expect(plan.validation.ok).toBe(true);
    expect(plan.validation.room).toBe(1);

    const tl = timeline(plan);
    const deliveredPose = poseAt(plan, tl.slideEnd ?? tl.end, true);
    expect(deliveredPose.ir[0]).toBeGreaterThan(0.5);
    expect(deliveredPose.ir[1]).toBe(0);
    expect(deliveredPose.countdown).toBe(0);
    expect(deliveredPose.buzzer).toBe(0);
  });

  it("rejects a package outside the temperature range", () => {
    expect(validate(0, 30).tempOk).toBe(false);
    expect(validate(0, 30).ok).toBe(false);
    expect(validate(0, 30).reason).toBe("TEMP_OUT_OF_RANGE");
    expect(validate(0, 30).room).toBeNull();
  });

  it("uses servo 2 for room 1 (IR1) and servo 3 for room 2 (IR2)", () => {
    const p0plan = makePlan(0, 0, 22);
    const p0 = poseAt(p0plan, (timeline(p0plan).divertStart ?? 0) + 0.5, true);
    expect(p0.servo[1]).toBeGreaterThan(0.5);
    expect(p0.servo[2]).toBe(0);

    const p1plan = makePlan(1, 0, 24);
    const tl1 = timeline(p1plan);
    const p1 = poseAt(p1plan, (tl1.divertStart ?? 0) + 0.5, true);
    expect(p1.servo[2]).toBeGreaterThan(0.5);
    expect(p1.servo[1]).toBe(0);

    const p1Delivered = poseAt(p1plan, tl1.slideEnd ?? tl1.end, true);
    expect(p1Delivered.ir[1]).toBeGreaterThan(0.5);
    expect(p1Delivered.ir[0]).toBe(0);
  });

  it("delivers one package to each room after two cycles", () => {
    const s = run(27);
    expect(s.delivered).toEqual([1, 1]);
  });
});

describe("reject path (4-second countdown after HC-SR04 detection triggers buzzer)", () => {
  it("keeps the belt running, drops the package in the review box, runs a 4s countdown from usAt and then sounds the buzzer", () => {
    const plan = makePlan(0, 2, 22); // cycle 2 demo override -> fails the temperature check
    expect(plan.validation.ok).toBe(false);
    expect(plan.validation.reason).toBe("TEMP_OUT_OF_RANGE");
    const tl = timeline(plan);
    expect(tl.gateX).toBeNull();
    expect(tl.divertStart).toBeNull();

    const duringCountdown = poseAt(plan, tl.usAt + 1.5, true);
    expect(duringCountdown.countdown).toBeCloseTo(2.5, 2);
    expect(duringCountdown.buzzer).toBe(0);

    const beforeEnd = poseAt(plan, tl.fallStart - 0.1, true);
    expect(beforeEnd.pkg.x).toBeGreaterThan(BELT.xMax - 0.25);

    const buzzerPose = poseAt(plan, tl.usAt + 4.2, true);
    expect(buzzerPose.pkg.x).toBe(REVIEW.x);
    expect(buzzerPose.pkg.z).toBe(REVIEW.z);
    expect(buzzerPose.rejected).toBe(true);
    expect(buzzerPose.countdown).toBe(0);
    expect(buzzerPose.buzzer).toBeGreaterThan(0.5);
  });

  it("counts the rejected package at the end of the cycle", () => {
    const s = run(45);
    expect(s.rejected).toBeGreaterThanOrEqual(1);
    expect(s.reviewPkg).toBe(2); // cycle 2 is PKG-03 (index 2, Acetaminofen 15g)
  });
});

describe("medicine requests", () => {
  it("consumes a queued request on the next cycle", () => {
    const s = createSim();
    s.requested = 1;
    start(s);
    const firstEnd = timeline(s.plan).end;
    for (let i = 0; i < (firstEnd + 0.2) * 30; i++) step(s, 1 / 30);
    expect(s.requested).toBeNull();
    expect(s.plan.pkgIndex).toBe(1);
  });

  it("sends an unrequested package detected by RFID to the review box and triggers 4s countdown + buzzer", () => {
    const plan = makePlan(0, 0, 22, false);
    expect(plan.validation.requestedOk).toBe(false);
    expect(plan.validation.reason).toBe("NOT_REQUESTED");
    expect(plan.validation.ok).toBe(false);
    expect(plan.validation.room).toBeNull();

    const tl = timeline(plan);
    const buzzerPose = poseAt(plan, tl.usAt + 4.2, true);
    expect(buzzerPose.pkg.x).toBe(REVIEW.x);
    expect(buzzerPose.pkg.z).toBe(REVIEW.z);
    expect(buzzerPose.rejected).toBe(true);
    expect(buzzerPose.countdown).toBe(0);
    expect(buzzerPose.buzzer).toBeGreaterThan(0.5);
  });
});

describe("DHT11 demo readings", () => {
  it("are whole °C and %RH values within a plausible indoor range", () => {
    for (let n = 0; n < 200; n++) {
      const r = dhtReading(n);
      expect(Number.isInteger(r.temperature)).toBe(true);
      expect(Number.isInteger(r.humidity)).toBe(true);
      expect(r.temperature).toBeGreaterThanOrEqual(20);
      expect(r.temperature).toBeLessThanOrEqual(30);
      expect(r.humidity).toBeGreaterThanOrEqual(40);
      expect(r.humidity).toBeLessThanOrEqual(70);
    }
  });

  it("show nothing before the simulation starts", () => {
    const s = createSim();
    step(s, 10);
    expect(s.dht).toBeNull();
  });

  it("update every DHT period while running", () => {
    const s = run(DHT_PERIOD * 5 + 0.05);
    expect(s.dhtCount).toBe(6); // initial reading + 5 periodic
  });
});
