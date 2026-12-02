import { TelegramService } from './telegram.service';
import { RateLimiter } from './rate-limit';

jest.mock('@nestjs/event-emitter', () => ({ OnEvent: () => () => undefined }));
jest.mock('telegraf', () => ({
  Telegraf: jest.fn(),
  Markup: {
    inlineKeyboard: (b: any) => ({ kb: b }),
    button: { callback: (t: string, d: string) => ({ t, d }) },
  },
}));

function fakeBot() {
  const commands: Record<string, any> = {};
  const actions: any[] = [];
  const mws: any[] = [];
  return {
    commands,
    actions,
    mws,
    catch: jest.fn(),
    use: (f: any) => mws.push(f),
    start: jest.fn(),
    help: jest.fn(),
    command: (n: string, h: any) => (commands[n] = h),
    action: (p: any, h: any) => actions.push([p, h]),
  };
}

function ctx(text: string, chatId = 1) {
  return {
    chat: { id: chatId },
    message: { text },
    reply: jest.fn().mockResolvedValue(undefined),
    deleteMessage: jest.fn().mockResolvedValue(undefined),
    answerCbQuery: jest.fn().mockResolvedValue(undefined),
    editMessageText: jest.fn().mockResolvedValue(undefined),
  } as any;
}

const users: Record<string, any> = {
  '10': { id: 1, username: 'admin', displayName: 'Admin', role: 'ADMIN', active: true, telegramChatId: '10' },
  '20': { id: 2, username: 'enf', displayName: 'Enf', role: 'NURSE', active: true, telegramChatId: '20' },
};

function build() {
  const prisma: any = {
    user: {
      findUnique: jest.fn(async ({ where }: any) =>
        where.telegramChatId ? users[where.telegramChatId] ?? null : Object.values(users).find((u: any) => u.id === where.id),
      ),
      update: jest.fn(async () => ({})),
      updateMany: jest.fn(async () => ({})),
      findMany: jest.fn(async () => [users['10']]),
    },
  };
  const meds: any = {
    list: jest.fn(async () => [
      { id: 1, name: 'Paracetamol 500', room: 1, stock: 10, available: 8 },
      { id: 2, name: 'Ibuprofeno 400', room: 2, stock: 8, available: 0 },
    ]),
  };
  const requests: any = { create: jest.fn(async () => ({ id: 7 })), list: jest.fn(async () => []) };
  const auth: any = { validateCredentials: jest.fn(async (u: string, p: string) => (p === 'ok' ? users['20'] : null)) };
  const settings: any = { get: jest.fn(async () => true), set: jest.fn(async () => undefined) };
  const live: any = { snapshot: jest.fn(async () => ({ connection: { connected: true, mode: 'sim' }, systemEnabled: true, telegramEnabled: true, counters: {} })) };
  const serial: any = { status: jest.fn(async () => ({ path: 'COM3', connected: true })), connect: jest.fn(), disconnect: jest.fn() };
  const svc = new TelegramService(meds, requests, auth, settings, live, serial, prisma);
  const bot = fakeBot();
  svc.registerHandlers(bot);
  svc.bot = { telegram: { sendMessage: jest.fn() } };
  svc.active = true;
  return { svc, bot, prisma, meds, requests, auth, settings, serial };
}

describe('TelegramService', () => {
  it('registra todos los comandos', () => {
    const { bot } = build();
    for (const c of ['login', 'logout', 'medicamentos', 'pedir', 'mispedidos', 'estado', 'sistema', 'pausar', 'reanudar', 'telegram_off', 'telegram_on', 'puerto'])
      expect(bot.commands[c]).toBeDefined();
  });

  it('sin sesión pide /login', async () => {
    const { bot } = build();
    const c = ctx('/medicamentos', 99);
    await bot.commands.medicamentos(c);
    expect(c.reply.mock.calls[0][0]).toContain('/login');
  });

  it('enfermera no puede usar comandos de admin', async () => {
    const { bot, settings } = build();
    for (const cmd of ['pausar', 'reanudar', 'sistema', 'puerto', 'telegram_off']) {
      const c = ctx(`/${cmd}`, 20);
      await bot.commands[cmd](c);
      expect(c.reply.mock.calls[0][0]).toContain('permiso');
    }
    expect(settings.set).not.toHaveBeenCalled();
  });

  it('admin pausa y reanuda', async () => {
    const { bot, settings } = build();
    await bot.commands.pausar(ctx('/pausar', 10));
    expect(settings.set).toHaveBeenCalledWith('systemEnabled', false);
    await bot.commands.reanudar(ctx('/reanudar', 10));
    expect(settings.set).toHaveBeenCalledWith('systemEnabled', true);
  });

  it('admin cambia puerto', async () => {
    const { bot, serial } = build();
    await bot.commands.puerto(ctx('/puerto sim', 10));
    expect(serial.connect).toHaveBeenCalledWith({ path: 'SIM' });
    const bad = ctx('/puerto ;rm', 10);
    await bot.commands.puerto(bad);
    expect(bad.reply.mock.calls[0][0]).toContain('no válido');
  });

  it('/login válido guarda chatId y borra mensaje', async () => {
    const { bot, prisma } = build();
    const c = ctx('/login enf ok', 55);
    await bot.commands.login(c);
    expect(c.deleteMessage).toHaveBeenCalled();
    expect(prisma.user.update).toHaveBeenCalledWith({ where: { id: 2 }, data: { telegramChatId: '55' } });
  });

  it('/login inválido no guarda', async () => {
    const { bot, prisma } = build();
    const c = ctx('/login enf mal', 55);
    await bot.commands.login(c);
    expect(prisma.user.update).not.toHaveBeenCalled();
    expect(c.reply.mock.calls[0][0]).toContain('incorrectos');
  });

  it('/pedir muestra botones y confirma (con o sin habitación explícita)', async () => {
    const { bot, svc, requests } = build();
    const c = ctx('/pedir paracetamol 2', 20);
    await bot.commands.pedir(c);
    expect(c.reply.mock.calls[0][1].kb[0].d).toBe('ok:1:2');
    expect(c.reply.mock.calls[0][1].kb[1].d).toBe('ok:1:2:2');
    const [, handler] = bot.actions[0];
    const a = ctx('', 20);
    a.match = ['ok:1:2', '1', '2', undefined];
    await handler(a);
    expect(requests.create).toHaveBeenCalledWith(2, { medicationId: 1, quantity: 2 }, 'TELEGRAM');

    const cRoom = ctx('/pedir paracetamol 2 2', 20);
    await bot.commands.pedir(cRoom);
    expect(cRoom.reply.mock.calls[0][1].kb[0].d).toBe('ok:1:2:2');
    const aRoom = ctx('', 20);
    aRoom.match = ['ok:1:2:2', '1', '2', '2'];
    await handler(aRoom);
    expect(requests.create).toHaveBeenCalledWith(2, { medicationId: 1, quantity: 2, room: 2 }, 'TELEGRAM');
    expect(svc).toBeDefined();
  });

  it('/pedir rechaza si pausado y si excede disponibilidad', async () => {
    const { bot, settings } = build();
    const c1 = ctx('/pedir 1 50', 20);
    await bot.commands.pedir(c1);
    expect(c1.reply.mock.calls[0][0]).toContain('Solo hay 8');
    settings.get.mockImplementation(async (k: string) => (k === 'systemEnabled' ? false : true));
    const c2 = ctx('/pedir 1 1', 20);
    await bot.commands.pedir(c2);
    expect(c2.reply.mock.calls[0][0]).toContain('pausado');
  });

  it('409 y 503 se traducen', async () => {
    const { svc } = build();
    expect(svc.errorMessage({ status: 409 })).toContain('disponibilidad');
    expect(svc.errorMessage({ status: 503, response: { code: 'SYSTEM_DISABLED' } })).toContain('pausado');
  });

  it('con telegramEnabled=false enfermería es rechazada pero admin no', async () => {
    const { bot, settings } = build();
    settings.get.mockResolvedValue(false);
    const n = ctx('/medicamentos', 20);
    await bot.commands.medicamentos(n);
    expect(n.reply.mock.calls[0][0]).toContain('desactivado');
    const a = ctx('/medicamentos', 10);
    await bot.commands.medicamentos(a);
    expect(a.reply.mock.calls[0][0]).toContain('Medicamentos');
  });

  it('notifica al solicitante en REVIEW con motivo', async () => {
    const { svc } = build();
    await svc.onRequestUpdated({ id: 7, status: 'REVIEW', requestedById: 2, quantity: 1, medicationId: 1, reason: 'TEMP_OUT_OF_RANGE' });
    const [chat, txt] = (svc.bot.telegram.sendMessage as jest.Mock).mock.calls[0];
    expect(chat).toBe('20');
    expect(txt).toContain('temperatura fuera de rango');
  });

  it('alerta a admins en REVIEW y stock bajo', async () => {
    const { svc } = build();
    await svc.onInspection({ status: 'REVIEW', rfidTag: 'A1', reason: 'UNKNOWN_TAG', tempC: 24 });
    await svc.onStockLow({ name: 'X', stock: 2 });
    expect((svc.bot.telegram.sendMessage as jest.Mock).mock.calls.length).toBe(2);
  });

  it('rate limiter bloquea tras el máximo', () => {
    const r = new RateLimiter(2, 1000);
    expect(r.allow('a', 0)).toBe(true);
    expect(r.allow('a', 1)).toBe(true);
    expect(r.allow('a', 2)).toBe(false);
    expect(r.allow('a', 2000)).toBe(true);
  });

  it('se desactiva sin token', async () => {
    const { svc } = build();
    svc.active = false;
    svc.bot = null;
    delete process.env.TELEGRAM_BOT_TOKEN;
    await expect(svc.onModuleInit()).resolves.toBeUndefined();
    expect(svc.active).toBe(false);
  });
});
