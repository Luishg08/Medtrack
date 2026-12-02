import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { Markup, Telegraf } from 'telegraf';
import {
  AuthServiceToken,
  LiveStateServiceToken,
  MedicationsServiceToken,
  PrismaServiceToken,
  RequestsServiceToken,
  SerialServiceToken,
  SettingsServiceToken,
} from './deps';
import { RateLimiter } from './rate-limit';

type Role = 'ADMIN' | 'NURSE';
interface TgUser {
  id: number;
  username: string;
  displayName: string;
  role: Role;
  active?: boolean;
}

export const COMMANDS_NURSE = [
  { command: 'medicamentos', description: 'Lista de medicamentos y disponibles' },
  { command: 'pedir', description: 'Pedir: /pedir <id|nombre> <cantidad> [hab 1|2]' },
  { command: 'mispedidos', description: 'Mis solicitudes' },
  { command: 'cancelar', description: 'Cancelar solicitud: /cancelar <id>' },
  { command: 'estado', description: 'Estado por habitación: /estado [1|2]' },
  { command: 'login', description: 'Vincular cuenta: /login usuario contraseña' },
  { command: 'logout', description: 'Desvincular cuenta' },
];
export const COMMANDS_ADMIN = [
  { command: 'sistema', description: 'Estado general del sistema' },
  { command: 'pausar', description: 'Pausar integración (interruptor maestro)' },
  { command: 'reanudar', description: 'Reanudar integración' },
  { command: 'telegram_off', description: 'Desactivar bot para enfermería' },
  { command: 'telegram_on', description: 'Activar bot' },
  { command: 'puerto', description: 'Ver/cambiar puerto: /puerto COM4 | SIM' },
];

const STATUS_ICON: Record<string, string> = {
  PENDING: '🕒',
  IN_TRANSIT: '🚚',
  DELIVERED: '✅',
  REVIEW: '⚠️',
  CANCELLED: '❌',
};
const STATUS_ES: Record<string, string> = {
  PENDING: 'Pendiente',
  IN_TRANSIT: 'En tránsito',
  DELIVERED: 'Entregado',
  REVIEW: 'En revisión',
  CANCELLED: 'Cancelado',
};
const REASON_ES: Record<string, string> = {
  TEMP_OUT_OF_RANGE: 'temperatura fuera de rango',
  UNKNOWN_TAG: 'etiqueta RFID desconocida',
  NOT_REQUESTED: 'medicamento no solicitado (sin pedido activo)',
};

const esc = (s: unknown) => String(s ?? '');

@Injectable()
export class TelegramService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('Telegram');
  bot: any = null;
  active = false;
  private limiter = new RateLimiter(20, 10_000);

  constructor(
    @Inject(MedicationsServiceToken) private readonly meds: any,
    @Inject(RequestsServiceToken) private readonly requests: any,
    @Inject(AuthServiceToken) private readonly auth: any,
    @Inject(SettingsServiceToken) private readonly settings: any,
    @Inject(LiveStateServiceToken) private readonly live: any,
    @Inject(SerialServiceToken) private readonly serial: any,
    @Inject(PrismaServiceToken) private readonly prisma: any,
  ) {}

  // ───────────── ciclo de vida ─────────────
  async onModuleInit() {
    const token = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
    if (!token) {
      this.logger.warn('TELEGRAM_BOT_TOKEN vacío: bot de Telegram DESACTIVADO (el resto del sistema funciona normal).');
      return;
    }
    try {
      this.bot = this.createBot(token);
      this.registerHandlers(this.bot);
      // launch() no resuelve hasta que se detiene: no esperar, pero capturar errores
      const launched: Promise<void> = this.bot.launch({ dropPendingUpdates: true });
      launched.catch((e: Error) => {
        this.active = false;
        this.logger.error(`Bot de Telegram detenido: ${e.message}`);
      });
      this.active = true;
      await this.bot.telegram
        .setMyCommands([...COMMANDS_NURSE, ...COMMANDS_ADMIN])
        .catch((e: Error) => this.logger.warn(`setMyCommands falló: ${e.message}`));
      this.logger.log('Bot de Telegram iniciado.');
    } catch (e: any) {
      this.active = false;
      this.logger.error(`No se pudo iniciar Telegram (se continúa sin bot): ${e?.message}`);
    }
  }

  async onModuleDestroy() {
    try {
      if (this.bot && this.active) this.bot.stop('shutdown');
    } catch {
      /* ignore */
    }
  }

  protected createBot(token: string) {
    return new Telegraf(token);
  }

  // ───────────── registro de handlers ─────────────
  registerHandlers(bot: any) {
    bot.catch((err: any, ctx: any) => {
      this.logger.error(`Error en update: ${err?.message}`);
      ctx?.reply?.('⚠️ Ocurrió un error inesperado.').catch?.(() => undefined);
    });

    // rate limit por chat
    bot.use(async (ctx: any, next: any) => {
      const id = ctx.chat?.id ?? ctx.from?.id;
      if (id !== undefined && !this.limiter.allow(String(id))) {
        if (this.limiter.shouldWarn(String(id))) await ctx.reply('⏳ Demasiados mensajes, espera unos segundos.');
        return;
      }
      return next();
    });

    bot.start((ctx: any) =>
      ctx.reply(
        '👋 *MEDTRACK 360*\nVincula tu cuenta con `/login usuario contraseña`.\nUsa el menú de comandos para ver opciones.',
        { parse_mode: 'Markdown' },
      ),
    );
    bot.help((ctx: any) =>
      ctx.reply(
        [...COMMANDS_NURSE, ...COMMANDS_ADMIN].map((c) => `/${c.command} — ${c.description}`).join('\n'),
      ),
    );

    bot.command('login', (ctx: any) => this.wrap(ctx, () => this.cmdLogin(ctx)));
    bot.command('logout', this.guard(['ADMIN', 'NURSE'], (ctx, u) => this.cmdLogout(ctx, u)));

    const any = ['ADMIN', 'NURSE'] as Role[];
    bot.command('medicamentos', this.guard(any, (ctx) => this.cmdMedicamentos(ctx)));
    bot.command('pedir', this.guard(any, (ctx, u) => this.cmdPedir(ctx, u)));
    bot.command('mispedidos', this.guard(any, (ctx, u) => this.cmdMisPedidos(ctx, u)));
    bot.command('cancelar', this.guard(any, (ctx, u) => this.cmdCancelar(ctx, u)));
    bot.command('estado', this.guard(any, (ctx) => this.cmdEstado(ctx)));

    const admin = ['ADMIN'] as Role[];
    bot.command('sistema', this.guard(admin, (ctx) => this.cmdSistema(ctx)));
    bot.command('pausar', this.guard(admin, (ctx) => this.cmdToggle(ctx, 'systemEnabled', false)));
    bot.command('reanudar', this.guard(admin, (ctx) => this.cmdToggle(ctx, 'systemEnabled', true)));
    bot.command('telegram_off', this.guard(admin, (ctx) => this.cmdToggle(ctx, 'telegramEnabled', false)));
    bot.command('telegram_on', this.guard(admin, (ctx) => this.cmdToggle(ctx, 'telegramEnabled', true)));
    bot.command('puerto', this.guard(admin, (ctx) => this.cmdPuerto(ctx)));

    bot.action(/^ok:(\d+):(\d+)(?::(\d+))?$/, this.guard(any, (ctx, u) => this.actConfirm(ctx, u)));
    bot.action(/^cancel:(\d+)$/, this.guard(any, (ctx, u) => this.actCancel(ctx, u)));
    bot.action('no', (ctx: any) => this.wrap(ctx, async () => {
      await ctx.answerCbQuery?.('Cancelado');
      await ctx.editMessageText?.('❌ Pedido cancelado.').catch?.(() => undefined);
    }));
  }

  // ───────────── helpers ─────────────
  private args(ctx: any): string[] {
    const text: string = ctx.message?.text ?? '';
    return text.split(/\s+/).slice(1).filter(Boolean);
  }

  private async wrap(ctx: any, fn: () => Promise<any>) {
    try {
      await fn();
    } catch (e: any) {
      await ctx.reply(this.errorMessage(e)).catch?.(() => undefined);
    }
  }

  errorMessage(e: any): string {
    const status = e?.status ?? e?.getStatus?.() ?? e?.response?.statusCode;
    const code = e?.response?.code ?? e?.code ?? e?.response?.message;
    const msg = typeof e?.response?.message === 'string' ? e.response.message : e?.message;
    if (status === 503 || code === 'SYSTEM_DISABLED')
      return '⏸️ El sistema está pausado por un administrador. No se aceptan pedidos por ahora.';
    if (status === 409) return `🚫 Sin disponibilidad suficiente. ${msg ? `(${msg})` : ''}`.trim();
    if (status === 404) return '🔎 No encontrado.';
    if (status === 400) return `❗ Solicitud inválida${msg ? `: ${msg}` : ''}`;
    if (status === 401 || status === 403) return '🔒 No autorizado.';
    this.logger.error(`Error: ${e?.message}`);
    return '⚠️ Ocurrió un error. Inténtalo de nuevo.';
  }

  async userForChat(chatId: number | string): Promise<TgUser | null> {
    const u = await this.prisma.user.findUnique({ where: { telegramChatId: String(chatId) } });
    if (!u || u.active === false) return null;
    return { id: u.id, username: u.username, displayName: u.displayName, role: u.role, active: u.active };
  }

  /** Control de acceso por rol en cada comando. */
  guard(roles: Role[], fn: (ctx: any, user: TgUser) => Promise<any>) {
    return (ctx: any) =>
      this.wrap(ctx, async () => {
        const user = await this.userForChat(ctx.chat?.id ?? ctx.from?.id);
        if (!user) {
          if (ctx.callbackQuery) await ctx.answerCbQuery?.('Sin sesión').catch?.(() => undefined);
          return ctx.reply('🔒 Primero vincula tu cuenta: /login usuario contraseña');
        }
        if (!roles.includes(user.role)) {
          if (ctx.callbackQuery) await ctx.answerCbQuery?.('Sin permiso').catch?.(() => undefined);
          return ctx.reply('⛔ No tienes permiso para este comando.');
        }
        if (user.role !== 'ADMIN') {
          const enabled = await this.settings.get('telegramEnabled');
          if (enabled === false) return ctx.reply('🔕 El bot de Telegram está desactivado por un administrador.');
        }
        return fn(ctx, user);
      });
  }

  // ───────────── comandos ─────────────
  async cmdLogin(ctx: any) {
    const [username, ...rest] = this.args(ctx);
    const password = rest.join(' ');
    // borrar el mensaje con la contraseña (si se puede)
    try {
      await ctx.deleteMessage?.();
    } catch {
      /* sin permisos */
    }
    if (!username || !password) return ctx.reply('Uso: /login usuario contraseña');
    const chatId = String(ctx.chat?.id ?? ctx.from?.id);
    const user = await this.auth.validateCredentials(username, password);
    if (!user) return ctx.reply('🔒 Usuario o contraseña incorrectos.');
    // liberar el chat si estaba ligado a otro usuario (campo unique)
    await this.prisma.user.updateMany({ where: { telegramChatId: chatId, NOT: { id: user.id } }, data: { telegramChatId: null } });
    await this.prisma.user.update({ where: { id: user.id }, data: { telegramChatId: chatId } });
    return ctx.reply(
      `✅ Sesión vinculada: *${esc(user.displayName)}* (${user.role === 'ADMIN' ? 'Administrador' : 'Enfermería'}).\nEl mensaje con tu contraseña se intentó borrar; bórralo tú si sigue visible.`,
      { parse_mode: 'Markdown' },
    );
  }

  async cmdLogout(ctx: any, user: TgUser) {
    await this.prisma.user.update({ where: { id: user.id }, data: { telegramChatId: null } });
    return ctx.reply('👋 Sesión desvinculada. Hasta pronto.');
  }

  async cmdMedicamentos(ctx: any) {
    const [roomArg] = this.args(ctx);
    const room = roomArg === '1' || roomArg === '2' ? Number(roomArg) : undefined;
    if (roomArg && !room) return ctx.reply('Uso: /medicamentos [1|2]');
    const list: any[] = await this.meds.list({ room });
    if (!list?.length) return ctx.reply('No hay medicamentos registrados.');
    const lines = list.map(
      (m) => `#${m.id} ${m.name} — Hab ${m.room} — ${m.available > 0 ? '🟢' : '🔴'} disp: ${m.available}/${m.stock}`,
    );
    return ctx.reply(
      `💊 Medicamentos${room ? ` (Hab ${room})` : ''}\n${lines.join('\n')}\n\nPide con:\n/pedir <id|nombre> <cantidad> [habitación 1|2]\nEj: /pedir 1 2 1`,
    );
  }

  async cmdPedir(ctx: any, _user: TgUser) {
    const a = this.args(ctx);
    if (a.length < 2) {
      return ctx.reply(
        'Uso: /pedir <id|nombre> <cantidad> [habitación 1|2]\nEjemplos:\n• /pedir 1 2 (usa habitación por defecto o elígela con botón)\n• /pedir loratadina 2 1 (2 unidades para Habitación 1)\n• /pedir 1 2 hab2 (2 unidades para Habitación 2)',
      );
    }

    // Detectar si el último argumento especifica la habitación (ej: "hab1", "hab2", "h1", "h2", o un tercer número 1|2)
    let explicitRoom: number | undefined;
    let workArgs = [...a];
    const lastToken = workArgs[workArgs.length - 1];
    const roomPrefixMatch = /^(?:hab(?:itaci[oó]n)?|h|room)([12])$/i.exec(lastToken);

    if (roomPrefixMatch) {
      explicitRoom = Number(roomPrefixMatch[1]);
      workArgs.pop();
    } else if (
      workArgs.length >= 3 &&
      (lastToken === '1' || lastToken === '2') &&
      /^(?:hab(?:itaci[oó]n)?|h|room)$/i.test(workArgs[workArgs.length - 2])
    ) {
      explicitRoom = Number(lastToken);
      workArgs.splice(-2, 2);
    } else if (
      workArgs.length >= 3 &&
      (lastToken === '1' || lastToken === '2') &&
      /^\d+$/.test(workArgs[workArgs.length - 2])
    ) {
      // Formato: /pedir <id|nombre> <cantidad> <1|2>
      explicitRoom = Number(lastToken);
      workArgs.pop();
    }

    if (workArgs.length < 2) {
      return ctx.reply('Uso: /pedir <id|nombre> <cantidad> [habitación 1|2]\nEj: /pedir 1 2 1');
    }

    const qty = Number(workArgs[workArgs.length - 1]);
    const query = workArgs.slice(0, -1).join(' ');
    if (!Number.isInteger(qty) || qty < 1 || qty > 99) {
      return ctx.reply('❗ La cantidad debe ser un entero entre 1 y 99.');
    }

    if ((await this.settings.get('systemEnabled')) === false)
      return ctx.reply('⏸️ El sistema está pausado por un administrador. No se aceptan pedidos por ahora.');

    const list: any[] = await this.meds.list({});
    let matches = /^\d+$/.test(query) ? list.filter((m) => m.id === Number(query)) : [];
    if (!matches.length) matches = list.filter((m) => m.name.toLowerCase().includes(query.toLowerCase()));
    if (!matches.length) return ctx.reply(`🔎 No encontré "${query}". Mira /medicamentos`);
    if (matches.length > 1)
      return ctx.reply(`Varias coincidencias, usa el id:\n${matches.map((m) => `#${m.id} ${m.name}`).join('\n')}`);
    const m = matches[0];
    if (qty > m.available) return ctx.reply(`🚫 Solo hay ${m.available} disponible(s) de ${m.name}.`);
    const targetRoom = explicitRoom ?? m.room;
    const defaultCallback = explicitRoom ? `ok:${m.id}:${qty}:${targetRoom}` : `ok:${m.id}:${qty}`;
    const otherRoom = targetRoom === 1 ? 2 : 1;
    return ctx.reply(
      `¿Confirmar pedido?\n💊 ${m.name}\n🔢 Cantidad: ${qty}\n🏥 Destino: Habitación ${targetRoom}`,
      Markup.inlineKeyboard([
        Markup.button.callback(`✅ Confirmar (Hab ${targetRoom})`, defaultCallback),
        Markup.button.callback(`🏥 Enviar a Hab ${otherRoom}`, `ok:${m.id}:${qty}:${otherRoom}`),
        Markup.button.callback('❌ Cancelar', 'no'),
      ]),
    );
  }

  async actConfirm(ctx: any, user: TgUser) {
    const m = ctx.match;
    const medicationId = Number(m[1]);
    const quantity = Number(m[2]);
    const room = m[3] ? Number(m[3]) : undefined;
    try {
      const payload = room === 1 || room === 2 ? { medicationId, quantity, room } : { medicationId, quantity };
      const r = await this.requests.create(user.id, payload, 'TELEGRAM');
      await ctx.answerCbQuery?.('Pedido creado');
      const roomTxt = r?.room ? ` para Habitación ${r.room}` : room ? ` para Habitación ${room}` : '';
      const txt = `✅ Pedido #${r?.id ?? ''} creado (${quantity} u${roomTxt}). Pasa ${quantity > 1 ? `las ${quantity} unidades una por una` : 'el medicamento'} por el lector RFID.`;
      await ctx.editMessageText?.(txt).catch?.(() => undefined);
    } catch (e: any) {
      await ctx.answerCbQuery?.('No se pudo crear');
      const txt = this.errorMessage(e);
      await (ctx.editMessageText?.(txt) ?? ctx.reply(txt)).catch?.(() => undefined);
    }
  }

  async cmdMisPedidos(ctx: any, user: TgUser) {
    const list: any[] = await this.requests.list({ mine: true, userId: user.id, requestedById: user.id });
    const mine = (list ?? []).filter((r) => r.requestedById === undefined || r.requestedById === user.id).slice(0, 10);
    if (!mine.length) return ctx.reply('No tienes pedidos.');
    const cancellable = mine.filter((r) => r.status === 'PENDING' || r.status === 'IN_TRANSIT');
    const extra = cancellable.length
      ? Markup.inlineKeyboard(
          cancellable.map((r) => [Markup.button.callback(`❌ Cancelar pedido #${r.id}`, `cancel:${r.id}`)]),
        )
      : undefined;
    return ctx.reply(
      `📋 Mis pedidos\n${mine.map((r) => this.fmtRequest(r)).join('\n')}${cancellable.length ? '\n\nTambién puedes usar /cancelar <id>' : ''}`,
      extra,
    );
  }

  async cmdCancelar(ctx: any, user: TgUser) {
    const [idArg] = this.args(ctx);
    const id = Number(idArg);
    if (!idArg || !Number.isInteger(id) || id < 1) return ctx.reply('Uso: /cancelar <id>\nEj: /cancelar 1');
    const r = await this.requests.cancel(id, user);
    return ctx.reply(`❌ Pedido #${r?.id ?? id} cancelado. Si el medicamento pasa por el RFID sin otro pedido activo, se enviará a la caja de revisión.`);
  }

  async actCancel(ctx: any, user: TgUser) {
    const id = Number(ctx.match[1]);
    try {
      await this.requests.cancel(id, user);
      await ctx.answerCbQuery?.(`Pedido #${id} cancelado`);
      await ctx.reply(`❌ Pedido #${id} cancelado.`);
    } catch (e: any) {
      await ctx.answerCbQuery?.('No se pudo cancelar');
      await ctx.reply(this.errorMessage(e)).catch?.(() => undefined);
    }
  }

  fmtRequest(r: any) {
    const name = r.medication?.name ?? `med #${r.medicationId}`;
    const progress = r.note && /^Entregados \d+\/\d+$/.test(r.note) ? ` (${r.note})` : '';
    return `${STATUS_ICON[r.status] ?? '•'} #${r.id} ${name} ×${r.quantity} — Hab ${r.room} — ${STATUS_ES[r.status] ?? r.status}${progress}`;
  }

  async cmdEstado(ctx: any) {
    const [arg] = this.args(ctx);
    const rooms = arg === '1' || arg === '2' ? [Number(arg)] : arg ? null : [1, 2];
    if (!rooms) return ctx.reply('Uso: /estado [1|2]');
    const out: string[] = [];
    for (const room of rooms) {
      const meds: any[] = await this.meds.list({ room });
      const reqs: any[] = await this.requests.list({ room });
      const open = (reqs ?? []).filter((r) => r.status === 'PENDING' || r.status === 'IN_TRANSIT');
      out.push(
        `🏥 *Habitación ${room}*\n` +
          (meds.length ? meds.map((m) => `• ${m.name}: ${m.available}/${m.stock}`).join('\n') : '• sin medicamentos') +
          `\nSolicitudes activas: ${open.length}` +
          (open.length ? '\n' + open.slice(0, 5).map((r) => this.fmtRequest(r)).join('\n') : ''),
      );
    }
    return ctx.reply(out.join('\n\n'), { parse_mode: 'Markdown' });
  }

  async cmdSistema(ctx: any) {
    const s = await this.live.snapshot();
    const c = s.connection ?? {};
    const conn = c.connected ? `🟢 ${String(c.mode).toUpperCase()}${c.path ? ' ' + c.path : ''}` : '🔴 desconectado';
    const lastInsp = await this.prisma.inspection
      ?.findFirst?.({ orderBy: { createdAt: 'desc' } })
      .catch?.(() => null);
    const cnt = s.counters ?? {};
    const lines = [
      '🖥️ *Sistema MEDTRACK 360*',
      `Dispositivo: ${conn}`,
      c.lastSeen ? `Última señal: ${c.lastSeen}` : '',
      `Integración: ${s.systemEnabled ? '▶️ activa' : '⏸️ PAUSADA'}`,
      `Telegram: ${s.telegramEnabled ? '🟢 activo' : '🔕 desactivado'}`,
      `Estado ESP32: ${s.device?.state ?? '—'}${s.device?.paused ? ' (pausado)' : ''}`,
      `Contadores → Hab1: ${cnt.room1 ?? 0} · Hab2: ${cnt.room2 ?? 0} · Revisión: ${cnt.review ?? 0}`,
      lastInsp
        ? `Última inspección: ${lastInsp.status} ${lastInsp.rfidTag} (${lastInsp.tempC} °C${lastInsp.irConfirmed ? ', IR ✓' : ''}) — ${new Date(lastInsp.createdAt).toLocaleString('es-ES')}`
        : 'Última inspección: —',
    ].filter(Boolean);
    return ctx.reply(lines.join('\n'), { parse_mode: 'Markdown' });
  }

  async cmdToggle(ctx: any, key: 'systemEnabled' | 'telegramEnabled', value: boolean) {
    await this.settings.set(key, value);
    const msg =
      key === 'systemEnabled'
        ? value
          ? '▶️ Integración REANUDADA. El sistema vuelve a procesar RFID, servos y pedidos.'
          : '⏸️ Integración PAUSADA. El backend ignora RFID/servos y rechaza pedidos nuevos.'
        : value
          ? '🟢 Bot de Telegram ACTIVADO para todos los usuarios.'
          : '🔕 Bot de Telegram DESACTIVADO para enfermería (los administradores siguen con acceso).';
    return ctx.reply(msg);
  }

  async cmdPuerto(ctx: any) {
    const [arg] = this.args(ctx);
    if (!arg) {
      const st = await this.serial.status();
      return ctx.reply(
        `🔌 Puerto: ${st?.path ?? '—'} (${st?.connected ? 'conectado' : 'desconectado'}${st?.mode ? ', ' + st.mode : ''})\nCambiar: /puerto COM4 · /puerto SIM · /puerto off`,
      );
    }
    if (arg.toLowerCase() === 'off') {
      await this.serial.disconnect();
      return ctx.reply('🔌 Puerto desconectado.');
    }
    const path = arg.toUpperCase() === 'SIM' ? 'SIM' : arg;
    if (!/^(SIM|COM\d+|\/dev\/[\w.\-]+)$/i.test(path)) return ctx.reply('❗ Puerto no válido. Ej: /puerto COM4 o /puerto SIM');
    await this.serial.connect({ path });
    return ctx.reply(`🔌 Conectando a ${path}…`);
  }

  // ───────────── notificaciones push ─────────────
  async send(chatId: string | null | undefined, text: string, extra?: any) {
    if (!this.active || !this.bot || !chatId) return;
    try {
      await this.bot.telegram.sendMessage(chatId, text, extra);
    } catch (e: any) {
      this.logger.warn(`No se pudo enviar a ${chatId}: ${e?.message}`);
    }
  }

  private async notifyAdmins(text: string) {
    if (!this.active) return;
    const admins: any[] = await this.prisma.user.findMany({
      where: { role: 'ADMIN', active: true, telegramChatId: { not: null } },
    });
    await Promise.all(admins.map((a) => this.send(a.telegramChatId, text)));
  }

  private async telegramOn() {
    try {
      return (await this.settings.get('telegramEnabled')) !== false;
    } catch {
      return true;
    }
  }

  @OnEvent('request.updated')
  async onRequestUpdated(payload: any) {
    try {
      if (!this.active) return;
      const r = payload?.request ?? payload;
      if (!r || !['IN_TRANSIT', 'DELIVERED', 'REVIEW'].includes(r.status)) return;
      if (!(await this.telegramOn())) return;
      const user = await this.prisma.user.findUnique({ where: { id: r.requestedById ?? r.requestedBy?.id } });
      if (!user?.telegramChatId) return;
      const name = r.medication?.name ?? `med #${r.medicationId}`;
      let txt = `${STATUS_ICON[r.status]} Pedido #${r.id} (${name} ×${r.quantity} · Hab ${r.room ?? 1}): *${STATUS_ES[r.status]}*`;
      if (r.partialDelivery && r.deliveredUnits && r.remainingUnits) {
        txt = `📦 Pedido #${r.id} (${name} · Hab ${r.room ?? 1}): *Unidad ${r.deliveredUnits}/${r.quantity} entregada*. Faltan *${r.remainingUnits}* unidad(es) por pasar por el RFID.`;
      } else if (r.status === 'REVIEW') {
        const reason = payload?.reason ?? r.reason ?? r.note;
        txt += `\nMotivo: ${REASON_ES[reason] ?? reason ?? 'inspección fuera de especificaciones'}`;
      }
      await this.send(user.telegramChatId, txt, { parse_mode: 'Markdown' });
    } catch (e: any) {
      this.logger.warn(`onRequestUpdated: ${e?.message}`);
    }
  }

  @OnEvent('inspection.created')
  async onInspection(payload: any) {
    try {
      const i = payload?.inspection ?? payload;
      if (!i || i.status !== 'REVIEW') return;
      await this.notifyAdmins(
        `⚠️ *REVISIÓN* — ${esc(i.rfidTag)}\nMotivo: ${REASON_ES[i.reason] ?? i.reason ?? '—'}\nTemp: ${i.tempC} °C`.replace(/\*/g, ''),
      );
    } catch (e: any) {
      this.logger.warn(`onInspection: ${e?.message}`);
    }
  }

  @OnEvent('stock.low')
  async onStockLow(payload: any) {
    try {
      const m = payload?.medication ?? payload;
      await this.notifyAdmins(`📉 Stock bajo: ${m?.name ?? 'medicamento'} (quedan ${m?.stock ?? m?.available ?? '?'})`);
    } catch (e: any) {
      this.logger.warn(`onStockLow: ${e?.message}`);
    }
  }

  private lastConnected: boolean | null = null;
  @OnEvent('device.connection')
  async onDeviceConnection(payload: any) {
    try {
      const c = payload?.connection ?? payload;
      const connected = !!c?.connected;
      const was = this.lastConnected;
      this.lastConnected = connected;
      if (connected && was === false) return this.notifyAdmins(`🟢 Dispositivo reconectado (${c.mode ?? ''} ${c.path ?? ''})`.trim());
      if (!connected && was !== false) return this.notifyAdmins(`🔴 Dispositivo DESCONECTADO (${c?.mode ?? ''} ${c?.path ?? ''})`.trim());
    } catch (e: any) {
      this.logger.warn(`onDeviceConnection: ${e?.message}`);
    }
  }

  @OnEvent('settings.changed')
  async onSettingsChanged(payload: any) {
    try {
      const s = payload?.settings ?? payload;
      if (s && typeof s.systemEnabled === 'boolean' && this.prevSystem !== undefined && this.prevSystem !== s.systemEnabled) {
        await this.notifyAdmins(s.systemEnabled ? '▶️ Integración reanudada.' : '⏸️ Integración pausada.');
      }
      if (s && typeof s.systemEnabled === 'boolean') this.prevSystem = s.systemEnabled;
    } catch (e: any) {
      this.logger.warn(`onSettingsChanged: ${e?.message}`);
    }
  }
  private prevSystem: boolean | undefined;
}
