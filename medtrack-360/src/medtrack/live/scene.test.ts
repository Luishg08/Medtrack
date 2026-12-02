import { describe, expect, it } from "vitest";
import { GATES_X, REVIEW } from "../layout";
import {
  applyDeviceEvent,
  applyLiveState,
  createLiveScene,
  poseFromLiveScene,
  servoActivation,
  stepLiveScene,
} from "./scene";
import { EMPTY_LIVE } from "./types";

describe("LiveState → 3D scene mapping", () => {
  it("maps contract servos [S1 (120°->0°), S2 (45°->0°), S3 (45°->0°)] 1:1 to 3D slots", () => {
    expect(servoActivation([120, 45, 45])).toEqual([0, 0, 0]);
    expect(servoActivation([0, 45, 45])).toEqual([1, 0, 0]);
    expect(servoActivation([120, 0, 45])).toEqual([0, 1, 0]);
    expect(servoActivation([120, 45, 0])).toEqual([0, 0, 1]);
  });

  it("spawns and identifies a package on RFID_READ, updates temp, routes DELIVERED to room 1 and confirms via IR_TRIGGERED", () => {
    const s = createLiveScene();
    s.catalog.set("A1 B2 C3 D4", {
      name: "Paracetamol 500",
      room: 1,
      targetTempC: 24,
      tempToleranceC: 4,
    });

    const rfidFx = applyDeviceEvent(s, { event: "RFID_READ", data: { tag: "a1  b2 c3 d4", known: true } });
    expect(rfidFx.beep).toBe(true);
    expect(rfidFx.beepKind).toBe("detect");
    expect(s.visible).toBe(true);
    expect(s.identified).toBe(true);
    expect(s.tag).toBe("A1 B2 C3 D4");
    expect(s.medication).toBe("Paracetamol 500");

    applyDeviceEvent(s, {
      event: "TEMP_MEASURED",
      data: { tag: "A1 B2 C3 D4", tempC: 23.5, humidity: 52 },
    });
    expect(s.temp).toBe(23.5);
    expect(s.humidity).toBe(52);

    applyDeviceEvent(s, { event: "SERVO_MOVED", data: { servo: 2, angle: 0, room: 1 } });
    expect(s.servoTarget[1]).toBe(1);

    applyDeviceEvent(s, {
      event: "INSPECTION_RESULT",
      data: { tag: "A1 B2 C3 D4", tempC: 23.5, status: "DELIVERED", room: 1 },
    });
    expect(s.resolved).toBe(true);
    expect(s.validation?.ok).toBe(true);
    expect(s.wps.at(-1)?.x).toBe(GATES_X[0]);

    applyDeviceEvent(s, {
      event: "IR_TRIGGERED",
      data: { room: 1, tag: "A1 B2 C3 D4", detected: true },
    });
    expect(s.ir[0]).toBe(true);
    expect(s.ir[1]).toBe(false);
    expect(s.stageIdx).toBe(7);

    for (let i = 0; i < 120; i++) stepLiveScene(s, 0.05);
    const pose = poseFromLiveScene(s);
    expect(pose.servo[1]).toBeGreaterThan(0.9);
    expect(pose.ir[0]).toBe(1);
    expect(pose.stages.entrega).toBe("done");
  });

  it("routes rejected packages to REVIEW, starts a 4s countdown on REVIEW_COUNTDOWN and activates buzzer on BUZZER", () => {
    const s = createLiveScene();
    applyDeviceEvent(s, {
      event: "INSPECTION_RESULT",
      data: {
        tag: "E5 F6 07 18",
        tempC: 31,
        status: "REVIEW",
        reason: "TEMP_OUT_OF_RANGE",
      },
    });
    expect(s.validation?.ok).toBe(false);
    expect(s.validation?.tempOk).toBe(false);
    expect(s.wps.at(-1)?.x).toBe(REVIEW.x);
    expect(s.wps.at(-1)?.z).toBe(REVIEW.z);

    applyDeviceEvent(s, {
      event: "REVIEW_COUNTDOWN",
      data: { tag: "E5 F6 07 18", ms: 4000, reason: "TEMP_OUT_OF_RANGE" },
    });
    expect(s.countdown).toBe(4);
    expect(s.buzzerOn).toBe(false);

    stepLiveScene(s, 1.0);
    expect(s.countdown).toBeCloseTo(3.0, 2);

    const fx = applyDeviceEvent(s, {
      event: "BUZZER",
      data: { on: true, reason: "TEMP_OUT_OF_RANGE" },
    });
    expect(fx.beep).toBe(true);
    expect(s.countdown).toBe(0);
    expect(s.buzzerOn).toBe(true);

    stepLiveScene(s, 0.2);
    const pose = poseFromLiveScene(s);
    expect(pose.rejected).toBe(true);
    expect(pose.countdown).toBe(0);
    expect(pose.buzzer).toBeGreaterThan(0.5);
  });

  it("ignores device events when systemEnabled is false", () => {
    const s = createLiveScene();
    applyLiveState(s, { ...EMPTY_LIVE, systemEnabled: false });
    expect(s.enabled).toBe(false);
    expect(s.paused).toBe(true);

    applyDeviceEvent(s, { event: "RFID_READ", data: { tag: "A1 B2 C3 D4", known: true } });
    expect(s.visible).toBe(false);
  });
});
