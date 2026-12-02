import { Injectable, Logger } from '@nestjs/common';
import { EventEmitter2, OnEvent } from '@nestjs/event-emitter';
import { PrismaService } from '../prisma.service';
import { SettingsService } from '../settings.service';
import { MedicationsService } from '../medications/medications';
import { RequestsService } from '../requests/requests';
import { LiveStateService } from '../live/live';
import { SerialService } from '../serial/serial.service';
import { evaluateInspection, normalizeTag } from '../common/domain';

const PAUSABLE_EVENTS = new Set([
  'PACKAGE_DETECTED',
  'RFID_READ',
  'TEMP_MEASURED',
  'INSPECTION_RESULT',
  'SERVO_MOVED',
  'IR_TRIGGERED',
  'REVIEW_COUNTDOWN',
  'BUZZER',
]);

@Injectable()
export class AutomationsService {
  private readonly logger = new Logger('Automations');

  constructor(
    private prisma: PrismaService,
    private settings: SettingsService,
    private meds: MedicationsService,
    private requests: RequestsService,
    private live: LiveStateService,
    private serial: SerialService,
    private events: EventEmitter2,
  ) {}

  @OnEvent('serial.message')
  async onSerialMessage(payload: { msg: any; source: 'serial' | 'sim' | 'wifi' }) {
    if (!payload?.msg) return;
    await this.ingest(payload.msg, payload.source);
  }

  @OnEvent('device.connection')
  async onConnection(c: { connected: boolean; mode: string; path: string | null }) {
    if (!c.connected) return;
    await this.syncTags();
    if (!this.settings.cached('systemEnabled')) {
      try {
        this.serial.sendCommand({ cmd: 'PAUSE' });
      } catch {
        /* ignore */
      }
    }
  }

  @OnEvent('medications.changed')
  async onMedicationsChanged() {
    await this.syncTags(true);
  }

  @OnEvent('request.created')
  async onRequestCreated() {
    await this.syncTags(false);
  }

  @OnEvent('request.updated')
  async onRequestUpdated() {
    await this.syncTags(false);
  }

  @OnEvent('settings.changed')
  onSettingsChanged(s: { key?: string; value?: any }) {
    if (s?.key === 'systemEnabled') {
      try {
        this.serial.sendCommand({ cmd: s.value ? 'RESUME' : 'PAUSE' });
      } catch {
        /* ignore */
      }
    }
  }

  async syncTags(clearFirst = false) {
    try {
      const list = await this.meds.list({});
      if (clearFirst) {
        this.serial.sendCommand({ cmd: 'CLEAR_TAGS' });
      }
      for (const m of list) {
        const activeReq =
          (await this.requests.oldestInTransit(m.id).catch(() => null)) ??
          (await this.requests.oldestPending(m.id).catch(() => null));
        this.serial.sendCommand({
          cmd: 'SET_TAG',
          tag: m.rfidTag,
          name: m.name,
          targetTempC: m.targetTempC,
          tempToleranceC: m.tempToleranceC,
          room: activeReq?.room ?? m.room,
          requested: Boolean(activeReq) || Number(m.reserved ?? 0) > 0,
        });
      }
    } catch (e: any) {
      this.logger.warn(`syncTags omitido: ${e?.message ?? e}`);
    }
  }

  /** Ingesta unificada para Serial, SIM y Wi-Fi HTTP. */
  async ingest(msg: Record<string, any>, source: 'serial' | 'sim' | 'wifi') {
    if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return;
    this.live.markSeen(source);

    if (msg.type === 'telemetry') {
      this.live.applyTelemetry(msg);
      return;
    }

    if (msg.type !== 'event') return;
    const event = String(msg.event || '');
    const data = msg.data && typeof msg.data === 'object' ? msg.data : {};
    const systemEnabled = !!this.settings.cached('systemEnabled');

    // Con systemEnabled=false, descartar eventos de flujo/inspección sin tocar BD ni notificar
    if (!systemEnabled && PAUSABLE_EVENTS.has(event)) {
      return;
    }

    await this.prisma.deviceEvent.create({ data: { type: event, payload: data } }).catch(() => undefined);
    this.live.pushEvent(event, data);

    switch (event) {
      case 'BOOT': {
        await this.syncTags();
        if (!systemEnabled) {
          try {
            this.serial.sendCommand({ cmd: 'PAUSE' });
          } catch {
            /* ignore */
          }
        }
        break;
      }

      case 'PACKAGE_DETECTED': {
        this.live.setPackage({
          tag: null,
          medication: null,
          requestId: null,
          tempC: null,
          humidity: null,
          room: null,
          irConfirmed: false,
          status: 'IN_PROGRESS',
          reason: null,
        });
        break;
      }

      case 'RFID_READ': {
        const tag = normalizeTag(data.tag);
        const med = tag ? await this.meds.findByTag(tag).catch(() => null) : null;
        let req: any = null;
        if (med) {
          // Si ya hay un pedido IN_TRANSIT (p. ej. pedido de 2 unidades tras entregar la 1ra), continuarlo primero
          const inTransit = await this.requests.oldestInTransit(med.id).catch(() => null);
          if (inTransit) {
            req = inTransit;
          } else {
            const pending = await this.requests.oldestPending(med.id).catch(() => null);
            if (pending) {
              req = await this.requests.setStatus(pending.id, 'IN_TRANSIT').catch(() => pending);
            }
          }
        }
        this.live.setPackage({
          tag: tag || null,
          medication: med?.name ?? null,
          requestId: req?.id ?? null,
          tempC: null,
          humidity: null,
          room: req?.room ?? med?.room ?? null,
          irConfirmed: false,
          status: 'IN_PROGRESS',
          reason: !med ? 'UNKNOWN_TAG' : !req ? 'NOT_REQUESTED' : null,
        });
        break;
      }

      case 'TEMP_MEASURED': {
        this.live.patchPackage({
          tempC: Number(data.tempC),
          humidity: data.humidity !== undefined && data.humidity !== null ? Number(data.humidity) : null,
        });
        break;
      }

      case 'IR_TRIGGERED': {
        this.live.patchPackage({ irConfirmed: true });
        const tag = normalizeTag(data.tag) || this.live.currentPackage?.tag;
        if (tag && this.prisma.inspection?.findFirst && this.prisma.inspection?.update) {
          const last = await this.prisma.inspection
            .findFirst({ where: { rfidTag: tag }, orderBy: { createdAt: 'desc' } })
            .catch(() => null);
          if (last) {
            const updated = await this.prisma.inspection
              .update({
                where: { id: last.id },
                data: { irConfirmed: true },
                include: { medication: true },
              })
              .catch(() => null);
            this.events.emit('inspection.created', updated ?? { ...last, irConfirmed: true });
          }
        }
        break;
      }

      case 'REVIEW_COUNTDOWN': {
        this.live.patchPackage({ countdownMs: Number(data.ms) || 4000, countdownStartedAt: new Date().toISOString() });
        break;
      }

      case 'BUZZER': {
        if (data.on) {
          this.live.patchPackage({ countdownMs: 0 });
        }
        break;
      }

      case 'INSPECTION_RESULT': {
        const tag = normalizeTag(data.tag);
        const tempC = Number(data.tempC);
        const humidity = data.humidity !== undefined && data.humidity !== null ? Number(data.humidity) : null;
        const irConfirmed = Boolean(data.irConfirmed ?? this.live.currentPackage?.irConfirmed);
        const med = tag ? await this.meds.findByTag(tag).catch(() => null) : null;

        let req: any = null;
        if (med) {
          req =
            (await this.requests.oldestInTransit(med.id).catch(() => null)) ??
            (await this.requests.oldestPending(med.id).catch(() => null));
        }
        const effectiveMed = med && req?.room ? { ...med, room: req.room } : med;
        const decision = evaluateInspection(effectiveMed, tempC, !!req);

        const inspection = await this.prisma.inspection
          .create({
            data: {
              rfidTag: tag,
              medicationId: med?.id ?? null,
              requestId: req?.id ?? null,
              tempC,
              humidity,
              room: decision.room,
              irConfirmed,
              status: decision.status,
              reason: decision.reason,
            },
            include: { medication: true },
          })
          .catch(() => null);

        if (req) {
          if (decision.status === 'DELIVERED') {
            const qty = Number(req.quantity ?? 1);
            if (qty > 1 && typeof this.requests.recordUnitDelivery === 'function') {
              const deliveredSoFar =
                (await this.prisma.inspection?.count?.({
                  where: { requestId: req.id, status: 'DELIVERED' },
                }).catch(() => 1)) || 1;
              await this.requests.recordUnitDelivery(req.id, deliveredSoFar).catch(() => undefined);
            } else {
              await this.requests.setStatus(req.id, 'DELIVERED', decision.reason ?? undefined).catch(() => undefined);
            }
          } else {
            await this.requests.setStatus(req.id, decision.status, decision.reason ?? undefined).catch(() => undefined);
          }
        }

        const pkgPatch = {
          tag,
          medication: med?.name ?? null,
          requestId: req?.id ?? null,
          tempC,
          humidity,
          room: decision.room,
          irConfirmed,
          status: decision.status,
          reason: decision.reason,
        };
        if (this.live.currentPackage) this.live.patchPackage(pkgPatch);
        else this.live.setPackage(pkgPatch);

        if (decision.status === 'REVIEW') this.live.count('review');
        else if (decision.room === 1) this.live.count('room1');
        else if (decision.room === 2) this.live.count('room2');

        this.events.emit(
          'inspection.created',
          inspection ?? {
            ...pkgPatch,
            rfidTag: tag,
            medicationId: med?.id ?? null,
            medication: med,
            createdAt: new Date(),
          },
        );
        break;
      }
    }
  }
}
