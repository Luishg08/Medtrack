import { Injectable, OnModuleInit, Controller, Get, Query, Sse, Req, MessageEvent } from '@nestjs/common';
import { EventEmitter2, OnEvent } from '@nestjs/event-emitter';
import { Observable, Subject, interval, merge, map, startWith } from 'rxjs';
import { PrismaService } from '../prisma.service';
import { SettingsService } from '../settings.service';
import { Roles } from '../auth/decorators';

const WIFI_TIMEOUT_MS = 10_000;

@Injectable()
export class LiveStateService implements OnModuleInit {
  private conn = { mode: 'none' as string, path: null as string | null, connected: false };
  private lastSeen: Date | null = null;
  private wifiSeen = 0;
  device = {
    state: 'IDLE',
    distanceCm: 0,
    tempC: 0,
    humidity: 0,
    ir: [false, false] as [boolean, boolean],
    countdownMs: 0,
    tag: null as string | null,
    servos: [120, 50, 50],
    buzzer: false,
    paused: false,
  };
  currentPackage: any = null;
  counters = { room1: 0, room2: 0, review: 0 };
  private recent: { at: string; event: string; data: any }[] = [];

  constructor(private settings: SettingsService, private prisma: PrismaService, private events: EventEmitter2) {}

  async onModuleInit() {
    try {
      const groups = await this.prisma.inspection.groupBy({ by: ['status', 'room'], _count: { _all: true } });
      for (const g of groups) {
        if (g.status === 'REVIEW') this.counters.review += g._count._all;
        else if (g.room === 1) this.counters.room1 += g._count._all;
        else if (g.room === 2) this.counters.room2 += g._count._all;
      }
    } catch {
      /* sin BD */
    }
    setInterval(() => this.emitState(), 5000).unref(); // refresca conexión (timeout wifi)
  }

  snapshot() {
    const wifiAlive = Date.now() - this.wifiSeen < WIFI_TIMEOUT_MS;
    let connection: any;
    if (this.conn.connected) connection = { mode: this.conn.mode, path: this.conn.path, connected: true, lastSeen: this.lastSeen?.toISOString() ?? null };
    else if (wifiAlive) connection = { mode: 'wifi', path: null, connected: true, lastSeen: this.lastSeen?.toISOString() ?? null };
    else connection = { mode: this.conn.path ? this.conn.mode : 'none', path: this.conn.path, connected: false, lastSeen: this.lastSeen?.toISOString() ?? null };
    const systemEnabled = !!this.settings.cached('systemEnabled');
    return {
      connection,
      systemEnabled,
      telegramEnabled: !!this.settings.cached('telegramEnabled'),
      device: { ...this.device, paused: this.device.paused || !systemEnabled },
      currentPackage: this.currentPackage,
      counters: { ...this.counters },
      recentEvents: this.recent.slice(-30),
    };
  }

  emitState() {
    this.events.emit('live.state', this.snapshot());
  }

  markSeen(source: 'serial' | 'sim' | 'wifi') {
    this.lastSeen = new Date();
    if (source === 'wifi') this.wifiSeen = Date.now();
  }

  applyTelemetry(m: any) {
    const d = this.device;
    d.state = m.state ?? d.state;
    d.distanceCm = Number(m.distanceCm ?? d.distanceCm) || 0;
    d.tempC = Number(m.tempC ?? d.tempC) || 0;
    d.humidity = Number(m.humidity ?? d.humidity) || 0;
    d.ir = Array.isArray(m.ir) ? [Boolean(m.ir[0]), Boolean(m.ir[1])] : d.ir;
    d.countdownMs = Number(m.countdownMs) || 0;
    d.tag = m.tag ?? null;
    d.servos = Array.isArray(m.servos) ? m.servos : d.servos;
    d.buzzer = !!m.buzzer;
    d.paused = !!m.paused;
    this.emitState();
  }

  setPackage(p: any) {
    this.currentPackage = p;
    this.emitState();
  }
  patchPackage(patch: any) {
    if (this.currentPackage) this.currentPackage = { ...this.currentPackage, ...patch };
    this.emitState();
  }
  pushEvent(event: string, data: any) {
    const e = { at: new Date().toISOString(), event, data: data ?? {} };
    this.recent.push(e);
    if (this.recent.length > 50) this.recent.shift();
    this.events.emit('live.device-event', e);
  }
  count(kind: 'room1' | 'room2' | 'review') {
    this.counters[kind]++;
  }

  @OnEvent('device.connection')
  onConnection(c: { connected: boolean; mode: string; path: string | null }) {
    this.conn = { mode: c.mode, path: c.path, connected: c.connected };
    if (c.connected) this.lastSeen = new Date();
    this.emitState();
  }
  @OnEvent('settings.changed')
  onSettings() {
    this.emitState();
  }
}

@Injectable()
export class StreamService {
  private subject = new Subject<MessageEvent>();
  constructor(private live: LiveStateService) {}
  push(type: string, data: any) {
    this.subject.next({ type, data });
  }
  stream(): Observable<MessageEvent> {
    return merge(
      this.subject.asObservable(),
      interval(15000).pipe(map(() => ({ type: 'ping', data: { t: Date.now() } }) as MessageEvent)),
    ).pipe(startWith({ type: 'state', data: this.live.snapshot() } as MessageEvent));
  }
  @OnEvent('live.state') onState(s: any) { this.push('state', s); }
  @OnEvent('live.device-event') onDev(e: any) { this.push('device-event', e); }
  @OnEvent('inspection.created') onInsp(i: any) { this.push('inspection', i); }
  @OnEvent('request.created') onReqC(r: any) { this.push('request', { ...r, _event: 'created' }); }
  @OnEvent('request.updated') onReqU(r: any) { this.push('request', { ...r, _event: 'updated' }); }
  @OnEvent('settings.changed') onSet(s: any) { this.push('settings', this.live.snapshot() && { systemEnabled: s.systemEnabled, telegramEnabled: s.telegramEnabled }); }
}

@Controller()
export class LiveController {
  constructor(private live: LiveStateService, private streamSvc: StreamService, private prisma: PrismaService) {}

  @Get('device/state') state() { return this.live.snapshot(); }

  @Sse('stream')
  stream(@Req() req: any): Observable<MessageEvent> {
    return this.streamSvc.stream();
  }

  @Get('inspections')
  inspections(@Query('limit') limit?: string) {
    return this.prisma.inspection.findMany({ include: { medication: true }, orderBy: { createdAt: 'desc' }, take: Math.min(Number(limit) || 50, 500) });
  }

  @Get('events') @Roles('ADMIN')
  eventsList(@Query('limit') limit?: string) {
    return this.prisma.deviceEvent.findMany({ orderBy: { createdAt: 'desc' }, take: Math.min(Number(limit) || 100, 1000) });
  }
}
