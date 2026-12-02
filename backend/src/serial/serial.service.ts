import { Injectable, Logger, OnModuleInit, OnModuleDestroy, BadRequestException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { SerialPort } from 'serialport';
import { ReadlineParser } from '@serialport/parser-readline';
import { SettingsService } from '../settings.service';
import { PrismaService } from '../prisma.service';
import { ALLOWED_COMMANDS, encodeCommand, evaluateInspection, normalizeTag, parseLine } from '../common/domain';

export interface SimTagSpec {
  tag: string;
  name: string;
  targetTempC: number;
  tempToleranceC: number;
  room: number;
  requested?: boolean;
}

@Injectable()
export class SerialService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('Serial');
  private port: SerialPort | null = null;
  private parser: ReadlineParser | null = null;

  private connected = false;
  private mode: 'serial' | 'sim' | 'none' = 'none';
  private currentPath: string | null = null;
  private currentBaud = Number(process.env.SERIAL_BAUD || 115200);
  private manualDisconnect = false;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private wifiCommandQueue: Record<string, any>[] = [];

  // Estado del simulador software (modo SIM)
  private simTelemetryTimer: NodeJS.Timeout | null = null;
  private simPollTimer: NodeJS.Timeout | null = null;
  private simActionTimers: NodeJS.Timeout[] = [];
  private simTags = new Map<string, SimTagSpec>();
  private simState: 'IDLE' | 'INSPECTION' | 'DECISION' | 'DISPATCH' | 'ALARM' = 'IDLE';
  private simBusy = false;
  private simPaused = false;
  private simTemp = 23.5;
  private simHumidity = 52;
  private simDistance = 24.0;
  private simIr: [boolean, boolean] = [false, false];
  private simCountdownMs = 0;
  private simTag: string | null = null;
  private simServos: [number, number, number] = [120, 45, 45];
  private simBuzzer = false;

  constructor(
    private settings: SettingsService,
    private prisma: PrismaService,
    private events: EventEmitter2,
  ) {}

  async onModuleInit() {
    const cfg = (await this.settings.get('serial')) ?? {};
    const path = String(cfg.path || process.env.SERIAL_PORT || 'SIM').trim();
    const baudRate = Number(cfg.baudRate || process.env.SERIAL_BAUD || 115200);
    const autoConnect = cfg.autoConnect !== false;
    this.currentPath = path || null;
    this.currentBaud = baudRate;

    if (autoConnect && path) {
      await this.connect(path, baudRate).catch((e) =>
        this.logger.warn(`Auto-conexión falló (${path}): ${e?.message ?? e}`),
      );
    }
  }

  async onModuleDestroy() {
    this.manualDisconnect = true;
    this.clearTimers();
    await this.closePort();
  }

  status() {
    return {
      connected: this.connected,
      mode: this.mode,
      path: this.currentPath,
      baudRate: this.currentBaud,
    };
  }

  async listPorts() {
    const simEntry = {
      path: 'SIM',
      friendlyName: 'Simulador Software (ESP32)',
      manufacturer: 'MedTrack 360',
    };
    try {
      const ports = await SerialPort.list();
      return [
        simEntry,
        ...ports.map((p) => ({
          path: p.path,
          friendlyName: (p as any).friendlyName || p.manufacturer || p.path,
          manufacturer: p.manufacturer ?? null,
        })),
      ];
    } catch {
      return [simEntry];
    }
  }

  async connect(pathOrOpts: string | { path: string; baudRate?: number }, baudRate?: number) {
    const rawPath = typeof pathOrOpts === 'string' ? pathOrOpts : pathOrOpts?.path;
    const rawBaud = typeof pathOrOpts === 'string' ? baudRate : pathOrOpts?.baudRate;
    const path = String(rawPath ?? '').trim();
    if (!path) throw new BadRequestException('Puerto inválido');
    const baud = Number(rawBaud || this.currentBaud || process.env.SERIAL_BAUD || 115200);

    this.manualDisconnect = false;
    this.clearTimers();
    await this.closePort();

    this.currentPath = path;
    this.currentBaud = baud;
    await this.settings.set('serial', { path, baudRate: baud, autoConnect: true });

    if (path.toUpperCase() === 'SIM') {
      this.startSim();
      return this.status();
    }

    await this.openRealPort(path, baud);
    return this.status();
  }

  async disconnect() {
    this.manualDisconnect = true;
    this.clearTimers();
    await this.closePort();
    this.connected = false;
    this.mode = 'none';
    this.logger.log(`Puerto desconectado manualmente (${this.currentPath ?? 'ninguno'})`);
    await this.settings.set('serial', { path: this.currentPath, baudRate: this.currentBaud, autoConnect: false });
    this.events.emit('device.connection', { connected: false, mode: 'none', path: null });
    return { ok: true };
  }

  sendCommand(cmdObj: Record<string, any>) {
    if (!cmdObj || !ALLOWED_COMMANDS.includes(cmdObj.cmd)) {
      throw new BadRequestException(`Comando no permitido: ${cmdObj?.cmd}`);
    }
    if (this.mode === 'sim' && this.connected) {
      this.handleSimCommand(cmdObj);
      return true;
    }
    if (this.mode === 'serial' && this.port?.isOpen) {
      this.port.write(encodeCommand(cmdObj));
      return true;
    }
    this.wifiCommandQueue.push(cmdObj);
    if (this.wifiCommandQueue.length > 50) this.wifiCommandQueue.shift();
    return false;
  }

  drainWifiCommands(): Record<string, any>[] {
    if (!this.wifiCommandQueue.length) return [];
    const copy = [...this.wifiCommandQueue];
    this.wifiCommandQueue = [];
    return copy;
  }

  /** Fuerza la simulación de un paquete en modo SIM (incluso fuera de rango o tag desconocido). */
  async simulatePackage(input: { tag: string; tempC?: number; humidity?: number }) {
    if (this.mode !== 'sim' || !this.connected) {
      throw new BadRequestException('El simulador sólo está activo cuando el puerto está conectado en modo SIM');
    }
    if (this.simPaused) {
      throw new BadRequestException('El dispositivo simulado está pausado');
    }
    const tag = normalizeTag(input.tag);
    if (!tag) throw new BadRequestException('tag inválido');
    const spec = this.simTags.get(tag) ?? null;
    const tempC = input.tempC !== undefined ? Number(input.tempC) : spec ? spec.targetTempC : 24;
    const humidity = input.humidity !== undefined ? Number(input.humidity) : 52;

    this.runSimSequence(tag, spec, tempC, humidity);
    return { ok: true, tag, tempC, humidity };
  }

  // ───────────── Puerto Serial Real ─────────────

  private openRealPort(path: string, baudRate: number): Promise<void> {
    return new Promise((resolve) => {
      const port = new SerialPort({ path, baudRate, autoOpen: true });
      const parser = port.pipe(new ReadlineParser({ delimiter: '\n' }));
      this.port = port;
      this.parser = parser;

      port.on('open', () => {
        this.connected = true;
        this.mode = 'serial';
        this.logger.log(`Conectado a ${path} (${baudRate} baud)`);
        this.events.emit('device.connection', { connected: true, mode: 'serial', path });
        resolve();
      });

      parser.on('data', (line: string) => {
        const msg = parseLine(line);
        if (!msg) return;
        if (msg.type === 'event') {
          this.logger.log(`[ESP32] ${msg.event} ${JSON.stringify(msg.data ?? {})}`);
        }
        this.events.emit('serial.message', { msg, source: 'serial' });
      });

      port.on('error', (err) => {
        this.logger.warn(`Error serial (${path}): ${err.message}`);
        this.handleDisconnect(path, baudRate);
        resolve();
      });

      port.on('close', () => {
        this.logger.warn(`Puerto serial cerrado (${path})`);
        this.handleDisconnect(path, baudRate);
      });
    });
  }

  private handleDisconnect(path: string, baudRate: number) {
    const wasConnected = this.connected;
    this.connected = false;
    this.mode = 'none';
    if (wasConnected) {
      this.events.emit('device.connection', { connected: false, mode: 'serial', path });
    }
    if (!this.manualDisconnect && !this.reconnectTimer) {
      this.reconnectTimer = setTimeout(() => {
        this.reconnectTimer = null;
        if (!this.manualDisconnect && this.currentPath === path) {
          this.logger.log(`Reintentando conexión serial a ${path}...`);
          this.closePort().then(() => this.openRealPort(path, baudRate));
        }
      }, 5000);
      this.reconnectTimer.unref();
    }
  }

  private async closePort() {
    if (this.parser) {
      this.parser.removeAllListeners();
      this.parser = null;
    }
    if (this.port) {
      const p = this.port;
      this.port = null;
      p.removeAllListeners();
      if (p.isOpen) {
        await new Promise<void>((res) => p.close(() => res()));
      }
    }
  }

  // ───────────── Simulador Software (SIM) ─────────────

  private startSim() {
    this.connected = true;
    this.mode = 'sim';
    this.simState = 'IDLE';
    this.simBusy = false;
    this.simPaused = !this.settings.cached('systemEnabled');
    this.simTag = null;
    this.simIr = [false, false];
    this.simCountdownMs = 0;
    this.simServos = [120, 45, 45];
    this.simBuzzer = false;

    this.logger.log('Simulador software (SIM) iniciado');
    this.events.emit('device.connection', { connected: true, mode: 'sim', path: 'SIM' });
    this.emitSimEvent('BOOT', { firmware: 'sim-2.0' });

    this.simTelemetryTimer = setInterval(() => this.emitSimTelemetry(), 400);
    this.simTelemetryTimer.unref();

    this.simPollTimer = setInterval(() => this.checkPendingForSim(), 4000);
    this.simPollTimer.unref();
  }

  private handleSimCommand(cmdObj: Record<string, any>) {
    switch (cmdObj.cmd) {
      case 'SET_TAG': {
        const tag = normalizeTag(cmdObj.tag);
        if (tag) {
          this.simTags.set(tag, {
            tag,
            name: String(cmdObj.name || tag),
            targetTempC: Number(cmdObj.targetTempC),
            tempToleranceC: Number(cmdObj.tempToleranceC),
            room: Number(cmdObj.room),
            requested: cmdObj.requested !== undefined ? Boolean(cmdObj.requested) : false,
          });
        }
        break;
      }
      case 'CLEAR_TAGS':
        this.simTags.clear();
        break;
      case 'PAUSE':
        this.simPaused = true;
        this.emitSimEvent('PAUSED', { paused: true });
        break;
      case 'RESUME':
        this.simPaused = false;
        this.emitSimEvent('PAUSED', { paused: false });
        break;
      case 'PING':
        this.emitSimEvent('PONG', {});
        break;
      case 'EXPECT':
        break;
    }
  }

  private async checkPendingForSim() {
    if (this.mode !== 'sim' || !this.connected || this.simPaused || this.simBusy) return;
    if (!this.settings.cached('systemEnabled')) return;
    try {
      const pending = await this.prisma.medRequest.findFirst({
        where: { status: { in: ['IN_TRANSIT', 'PENDING'] } },
        include: { medication: true },
        orderBy: { createdAt: 'asc' },
      });
      if (!pending?.medication) return;
      const m = pending.medication;
      const spec: SimTagSpec = {
        tag: m.rfidTag,
        name: m.name,
        targetTempC: m.targetTempC,
        tempToleranceC: m.tempToleranceC,
        room: pending.room || m.room,
        requested: true,
      };
      this.simTags.set(m.rfidTag, spec);
      // Variación realista dentro de tolerancia
      const tNoise = (Math.random() - 0.5) * Math.min(spec.tempToleranceC * 0.5, 1.5);
      this.runSimSequence(
        m.rfidTag,
        spec,
        Number((spec.targetTempC + tNoise).toFixed(1)),
        50 + Math.round(Math.random() * 10),
      );
    } catch {
      /* BD no disponible */
    }
  }

  private runSimSequence(tag: string, spec: SimTagSpec | null, tempC: number, humidity: number) {
    this.simBusy = true;
    const step = (delayMs: number, fn: () => void) => {
      const t = setTimeout(() => {
        if (this.mode === 'sim' && this.connected) fn();
      }, delayMs);
      t.unref();
      this.simActionTimers.push(t);
    };

    const setState = (next: typeof this.simState) => {
      const from = this.simState;
      if (from !== next) {
        this.simState = next;
        this.emitSimEvent('STATE_CHANGED', { from, to: next });
      }
    };

    step(50, () => {
      this.simIr = [false, false];
      this.simCountdownMs = 0;
      this.simTag = tag;
      setState('INSPECTION');
      this.emitSimEvent('RFID_READ', { tag, known: !!spec });
    });

    step(400, () => {
      this.simTemp = tempC;
      this.simHumidity = humidity;
      this.emitSimEvent('TEMP_MEASURED', { tag, tempC, humidity });
    });

    step(750, async () => {
      setState('DECISION');
      let hasActiveRequest = Boolean(spec?.requested);
      try {
        const activeReq = await this.prisma.medRequest.findFirst({
          where: {
            status: { in: ['PENDING', 'IN_TRANSIT'] },
            medication: { rfidTag: tag },
          },
        });
        hasActiveRequest = Boolean(activeReq);
      } catch {
        /* fallback a spec?.requested */
      }
      const decision = evaluateInspection(spec, tempC, hasActiveRequest);
      this.emitSimEvent('INSPECTION_RESULT', {
        tag,
        tempC,
        humidity,
        status: decision.status,
        reason: decision.reason,
        room: decision.room,
      });

      // Servo 1 (GPIO 25): 0° = abierto (empuja), 120° = reposo. Servos 2/3: 0° = abierto, 45° = reposo.
      setState(decision.status === 'DELIVERED' ? 'DISPATCH' : 'ALARM');
      this.simServos = [0, 45, 45];
      this.emitSimEvent('SERVO_MOVED', { servo: 1, angle: 0 });

      step(350, () => {
        // Servo 1 regresa a reposo (120°)
        this.simServos = [120, 45, 45];
        this.emitSimEvent('SERVO_MOVED', { servo: 1, angle: 120 });
      });

      const gateServo =
        decision.status === 'DELIVERED' && decision.room === 1
          ? 2
          : decision.status === 'DELIVERED' && decision.room === 2
            ? 3
            : null;

      const isReview = decision.status !== 'DELIVERED';

      step(650, () => {
        // HC-SR04 detecta el paquete al final de la banda (<8 cm)
        this.simDistance = 5.2;
        this.emitSimEvent('PACKAGE_DETECTED', { distanceCm: 5.2 });
        if (isReview) {
          this.simCountdownMs = 4000;
          this.emitSimEvent('REVIEW_COUNTDOWN', { tag, ms: 4000, reason: decision.reason });
        } else if (gateServo === 2) {
          this.simServos = [120, 0, 45];
          this.emitSimEvent('SERVO_MOVED', { servo: 2, angle: 0, room: 1 });
        } else if (gateServo === 3) {
          this.simServos = [120, 45, 0];
          this.emitSimEvent('SERVO_MOVED', { servo: 3, angle: 0, room: 2 });
        }
      });

      if (isReview) {
        step(4650, () => {
          this.simCountdownMs = 0;
          this.simBuzzer = true;
          this.emitSimEvent('BUZZER', { on: true, reason: decision.reason });
        });
        step(7650, () => {
          this.simBuzzer = false;
          this.emitSimEvent('BUZZER', { on: false, reason: null });
          this.simServos = [120, 45, 45];
          this.simTag = null;
          this.simDistance = 24.0;
          setState('IDLE');
          this.simBusy = false;
        });
      } else {
        step(1100, () => {
          this.simDistance = 24.0;
          if (decision.room === 1 || decision.room === 2) {
            this.simIr[decision.room - 1] = true;
            this.emitSimEvent('IR_TRIGGERED', { room: decision.room, tag, detected: true });
          }
        });
        step(2100, () => {
          this.simIr = [false, false];
          this.simServos = [120, 45, 45];
          if (gateServo) {
            this.emitSimEvent('SERVO_MOVED', { servo: gateServo, angle: 45, room: decision.room ?? undefined });
          }
          this.simTag = null;
          this.simDistance = 24.0;
          setState('IDLE');
          this.simBusy = false;
        });
      }
    });
  }

  private emitSimTelemetry() {
    if (this.mode !== 'sim' || !this.connected) return;
    const msg = {
      deviceId: 'medtrack-esp32-01',
      ts: Date.now(),
      type: 'telemetry',
      state: this.simState,
      distanceCm: this.simDistance,
      tempC: this.simTemp,
      humidity: this.simHumidity,
      ir: [...this.simIr],
      countdownMs: this.simCountdownMs,
      tag: this.simTag,
      servos: [...this.simServos],
      buzzer: this.simBuzzer,
      paused: this.simPaused,
      wifi: false,
    };
    if (this.simCountdownMs > 0) this.simCountdownMs = Math.max(0, this.simCountdownMs - 400);
    this.events.emit('serial.message', { msg, source: 'sim' });
  }

  private emitSimEvent(event: string, data: Record<string, any>) {
    const msg = {
      deviceId: 'medtrack-esp32-01',
      ts: Date.now(),
      type: 'event',
      event,
      data,
    };
    this.events.emit('serial.message', { msg, source: 'sim' });
  }

  private clearTimers() {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.simTelemetryTimer) {
      clearInterval(this.simTelemetryTimer);
      this.simTelemetryTimer = null;
    }
    if (this.simPollTimer) {
      clearInterval(this.simPollTimer);
      this.simPollTimer = null;
    }
    for (const t of this.simActionTimers) clearTimeout(t);
    this.simActionTimers = [];
  }
}
