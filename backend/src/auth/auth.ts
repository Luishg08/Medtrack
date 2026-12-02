import { Injectable, UnauthorizedException, CanActivate, ExecutionContext, ForbiddenException, Controller, Post, Get, Body, Req, Res, HttpCode, HttpException, OnModuleInit } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Cron, CronExpression } from '@nestjs/schedule';
import { IsString } from 'class-validator';
import * as bcrypt from 'bcryptjs';
import { createHmac, randomBytes, timingSafeEqual } from 'crypto';
import { PrismaService } from '../prisma.service';
import { IS_PUBLIC, ROLES, Public } from './decorators';

export const COOKIE = 'mt_sid';
export const SESSION_TTL_MS = 8 * 3600 * 1000;

const publicUser = (u: any) => ({ id: u.id, username: u.username, displayName: u.displayName, role: u.role });

@Injectable()
export class AuthService {
  private secret = process.env.SESSION_SECRET || 'dev-insecure-secret';
  private fails = new Map<string, { n: number; until: number }>();
  constructor(private prisma: PrismaService) {}

  sign(sid: string): string {
    return `${sid}.${createHmac('sha256', this.secret).update(sid).digest('hex')}`;
  }
  /** Devuelve el sid si la firma es válida, si no null. */
  unsign(value?: string): string | null {
    if (!value || typeof value !== 'string') return null;
    const i = value.lastIndexOf('.');
    if (i < 1) return null;
    const sid = value.slice(0, i);
    const expected = this.sign(sid);
    const a = Buffer.from(expected);
    const b = Buffer.from(value);
    return a.length === b.length && timingSafeEqual(a, b) ? sid : null;
  }

  async validateCredentials(username: string, password: string) {
    const user = await this.prisma.user.findUnique({ where: { username: String(username ?? '').trim() } });
    if (!user || !user.active) return null;
    const ok = await bcrypt.compare(String(password ?? ''), user.passwordHash);
    return ok ? user : null;
  }

  checkRate(key: string) {
    const f = this.fails.get(key);
    if (f && f.n >= 5 && f.until > Date.now()) throw new HttpException('Demasiados intentos, espera unos minutos', 429);
  }
  registerFail(key: string) {
    const f = this.fails.get(key);
    const n = f && f.until > Date.now() ? f.n + 1 : 1;
    this.fails.set(key, { n, until: Date.now() + 5 * 60_000 });
  }

  async createSession(userId: number, userAgent?: string) {
    const id = randomBytes(32).toString('hex');
    await this.prisma.session.create({ data: { id, userId, expiresAt: new Date(Date.now() + SESSION_TTL_MS), userAgent: userAgent?.slice(0, 250) } });
    return id;
  }

  async userFromSid(sid: string) {
    const s = await this.prisma.session.findUnique({ where: { id: sid }, include: { user: true } });
    if (!s || s.expiresAt < new Date() || !s.user.active) return null;
    return s.user;
  }

  async renew(sid: string) {
    await this.prisma.session.update({ where: { id: sid }, data: { expiresAt: new Date(Date.now() + SESSION_TTL_MS), lastSeenAt: new Date() } });
  }

  async destroy(sid: string) {
    await this.prisma.session.deleteMany({ where: { id: sid } });
  }

  setCookie(res: any, sid: string) {
    res.cookie(COOKIE, this.sign(sid), { httpOnly: true, sameSite: 'lax', path: '/', maxAge: SESSION_TTL_MS, secure: process.env.COOKIE_SECURE === 'true' });
  }

  @Cron(CronExpression.EVERY_HOUR)
  async cleanSessions() {
    await this.prisma.session.deleteMany({ where: { expiresAt: { lt: new Date() } } }).catch(() => undefined);
  }
}

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private reflector: Reflector, private auth: AuthService) {}
  async canActivate(ctx: ExecutionContext) {
    if (ctx.getType() !== 'http') return true;
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;
    const req = ctx.switchToHttp().getRequest();
    const sid = this.auth.unsign(req.cookies?.[COOKIE]);
    const user = sid ? await this.auth.userFromSid(sid) : null;
    if (!user) throw new UnauthorizedException();
    req.user = user;
    req.sid = sid;
    const roles = this.reflector.getAllAndOverride<string[]>(ROLES, targets);
    if (roles?.length && !roles.includes(user.role)) throw new ForbiddenException();
    return true;
  }
}

class LoginDto {
  @IsString() username: string;
  @IsString() password: string;
}

@Controller('auth')
export class AuthController {
  constructor(private auth: AuthService) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(@Body() dto: LoginDto, @Req() req: any, @Res({ passthrough: true }) res: any) {
    const key = `${req.ip}|${dto.username}`;
    this.auth.checkRate(key);
    const user = await this.auth.validateCredentials(dto.username, dto.password);
    if (!user) {
      this.auth.registerFail(key);
      throw new UnauthorizedException('Credenciales inválidas');
    }
    const sid = await this.auth.createSession(user.id, req.headers['user-agent']);
    this.auth.setCookie(res, sid);
    return { user: publicUser(user) };
  }

  @Get('me')
  async me(@Req() req: any, @Res({ passthrough: true }) res: any) {
    await this.auth.renew(req.sid);
    this.auth.setCookie(res, req.sid);
    return { user: publicUser(req.user) };
  }

  @Post('logout')
  @HttpCode(200)
  async logout(@Req() req: any, @Res({ passthrough: true }) res: any) {
    await this.auth.destroy(req.sid);
    res.clearCookie(COOKIE, { path: '/' });
    return { ok: true };
  }
}
