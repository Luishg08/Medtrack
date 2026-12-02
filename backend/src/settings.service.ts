import { Injectable, OnModuleInit } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from './prisma.service';

export const SETTING_DEFAULTS: Record<string, any> = {
  systemEnabled: true,
  telegramEnabled: true,
  serial: {
    path: process.env.SERIAL_PORT || 'SIM',
    baudRate: Number(process.env.SERIAL_BAUD || 115200),
    autoConnect: true,
  },
};

@Injectable()
export class SettingsService implements OnModuleInit {
  private cache = new Map<string, any>();
  constructor(private prisma: PrismaService, private events: EventEmitter2) {}

  async onModuleInit() {
    try {
      const rows = await this.prisma.setting.findMany();
      rows.forEach((r) => this.cache.set(r.key, r.value));
    } catch {
      /* sin BD: se usan defaults */
    }
  }

  /** Lectura síncrona desde caché (para LiveState). */
  cached<T = any>(key: string): T {
    return this.cache.has(key) ? this.cache.get(key) : SETTING_DEFAULTS[key];
  }

  async get<T = any>(key: string): Promise<T> {
    return this.cached<T>(key);
  }

  async set(key: string, value: any): Promise<void> {
    this.cache.set(key, value);
    try {
      await this.prisma.setting.upsert({ where: { key }, update: { value }, create: { key, value } });
    } catch {
      /* BD no disponible: sólo en memoria */
    }
    if (key !== 'serial') this.events.emit('settings.changed', { key, value, ...this.all() });
  }

  all() {
    return {
      systemEnabled: !!this.cached('systemEnabled'),
      telegramEnabled: !!this.cached('telegramEnabled'),
    };
  }
}
