import { Injectable, NotFoundException, ConflictException, ForbiddenException, BadRequestException, HttpException, Controller, Get, Post, Patch, Body, Param, Query, ParseIntPipe } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Cron, CronExpression } from '@nestjs/schedule';
import { IsInt, Min, Max, IsOptional, IsIn } from 'class-validator';
import { PrismaService } from '../prisma.service';
import { SettingsService } from '../settings.service';
import { Roles, CurrentUser } from '../auth/decorators';
import { reservedQty, LOW_STOCK_THRESHOLD } from '../common/domain';

export class CreateRequestDto {
  @IsInt() medicationId: number;
  @IsInt() @Min(1) @Max(100) quantity: number;
  @IsOptional() @IsInt() @IsIn([1, 2]) room?: number;
}

const INCLUDE = { medication: true, requestedBy: { select: { id: true, username: true, displayName: true } } };

@Injectable()
export class RequestsService {
  constructor(private prisma: PrismaService, private settings: SettingsService, private events: EventEmitter2) {}

  async create(userId: number, input: { medicationId: number; quantity: number; room?: number; note?: string }, source: 'WEB' | 'TELEGRAM' = 'WEB') {
    if (!this.settings.cached('systemEnabled')) throw new HttpException({ statusCode: 503, code: 'SYSTEM_DISABLED', message: 'Sistema deshabilitado' }, 503);
    const quantity = Number(input.quantity);
    if (!Number.isInteger(quantity) || quantity < 1) throw new BadRequestException('quantity inválida');
    const med = await this.prisma.medication.findUnique({
      where: { id: Number(input.medicationId) },
      include: { requests: { where: { status: { in: ['PENDING', 'IN_TRANSIT'] } }, select: { status: true, quantity: true } } },
    });
    if (!med || !med.active) throw new NotFoundException('Medicamento no encontrado');
    const available = med.stock - reservedQty(med.requests);
    if (quantity > available) {
      throw new ConflictException({ statusCode: 409, code: 'INSUFFICIENT_STOCK', message: `Disponibilidad insuficiente (disponible: ${available})`, available });
    }
    const targetRoom = input.room === 1 || input.room === 2 ? input.room : med.room;
    const req = await this.prisma.medRequest.create({
      data: { medicationId: med.id, requestedById: userId, quantity, room: targetRoom, source, note: input.note },
      include: INCLUDE,
    });
    this.events.emit('request.created', req);
    return req;
  }

  list(f: { room?: number; status?: string; userId?: number; limit?: number } = {}) {
    return this.prisma.medRequest.findMany({
      where: { ...(f.room ? { room: f.room } : {}), ...(f.status ? { status: f.status as any } : {}), ...(f.userId ? { requestedById: f.userId } : {}) },
      include: INCLUDE,
      orderBy: { createdAt: 'desc' },
      take: f.limit ?? 100,
    });
  }

  async get(id: number) {
    const r = await this.prisma.medRequest.findUnique({ where: { id }, include: INCLUDE });
    if (!r) throw new NotFoundException('Solicitud no encontrada');
    return r;
  }

  /**
   * Registra la entrega de 1 unidad física para una solicitud activa (quantity >= 1).
   * Si aún faltan unidades (deliveredCount < current.quantity), descuenta 1 del stock,
   * mantiene la solicitud en IN_TRANSIT y actualiza la nota "Entregados X/Y".
   * Solo cuando se completa la última unidad pasa la solicitud a DELIVERED.
   */
  async recordUnitDelivery(id: number, deliveredCount?: number) {
    const current = await this.get(id);
    if (current.status === 'DELIVERED') return current;

    let done = deliveredCount;
    if (done === undefined) {
      done = (await this.prisma.inspection?.count?.({ where: { requestId: id, status: 'DELIVERED' } }).catch(() => 0)) ?? 1;
      if (done < 1) done = 1;
    }

    if (current.quantity > 1 && done < current.quantity) {
      const [, updated] = await this.prisma.$transaction([
        this.prisma.medication.update({
          where: { id: current.medicationId },
          data: { stock: { decrement: 1 } },
        }),
        this.prisma.medRequest.update({
          where: { id },
          data: {
            status: 'IN_TRANSIT',
            note: `Entregados ${done}/${current.quantity}`,
          },
          include: INCLUDE,
        }),
      ]);
      const med = await this.prisma.medication.findUnique({ where: { id: current.medicationId } });
      if (med && med.stock < LOW_STOCK_THRESHOLD) {
        this.events.emit('stock.low', { medication: med, stock: med.stock });
      }
      this.events.emit('request.updated', {
        ...updated,
        deliveredUnits: done,
        remainingUnits: current.quantity - done,
        partialDelivery: true,
      });
      return updated;
    }

    // Última unidad (o pedido de 1 unidad): descontar solo la unidad restante que faltaba por descontar
    const alreadyDiscounted = current.quantity > 1 ? Math.max(0, done - 1) : 0;
    const dec = Math.max(1, current.quantity - alreadyDiscounted);
    const [, updated] = await this.prisma.$transaction([
      this.prisma.medication.update({
        where: { id: current.medicationId },
        data: { stock: { decrement: dec } },
      }),
      this.prisma.medRequest.update({
        where: { id },
        data: {
          status: 'DELIVERED',
          note: current.quantity > 1 ? `Entregados ${current.quantity}/${current.quantity}` : current.note,
        },
        include: INCLUDE,
      }),
    ]);
    const med = await this.prisma.medication.findUnique({ where: { id: current.medicationId } });
    if (med && med.stock < LOW_STOCK_THRESHOLD) {
      this.events.emit('stock.low', { medication: med, stock: med.stock });
    }
    this.events.emit('request.updated', updated);
    return updated;
  }

  /** Cambia estado y emite request.updated; DELIVERED descuenta stock. */
  async setStatus(id: number, status: 'PENDING' | 'IN_TRANSIT' | 'DELIVERED' | 'REVIEW' | 'CANCELLED', note?: string) {
    const current = await this.get(id);
    if (current.status === status) return current;
    let updated;
    if (status === 'DELIVERED') {
      const [, u] = await this.prisma.$transaction([
        this.prisma.medication.update({ where: { id: current.medicationId }, data: { stock: { decrement: current.quantity } } }),
        this.prisma.medRequest.update({ where: { id }, data: { status, note }, include: INCLUDE }),
      ]);
      updated = u;
      const med = await this.prisma.medication.findUnique({ where: { id: current.medicationId } });
      if (med && med.stock < LOW_STOCK_THRESHOLD) this.events.emit('stock.low', { medication: med, stock: med.stock });
    } else {
      updated = await this.prisma.medRequest.update({ where: { id }, data: { status, ...(note ? { note } : {}) }, include: INCLUDE });
    }
    this.events.emit('request.updated', updated);
    return updated;
  }

  async cancel(id: number, user: { id: number; role: string }) {
    const r = await this.get(id);
    if (user.role !== 'ADMIN' && r.requestedById !== user.id) throw new ForbiddenException();
    if (r.status !== 'PENDING' && r.status !== 'IN_TRANSIT') {
      throw new ConflictException('Sólo se pueden cancelar solicitudes pendientes o en tránsito');
    }
    return this.setStatus(id, 'CANCELLED', 'Cancelada por el usuario');
  }

  oldestPending(medicationId: number) {
    return this.prisma.medRequest.findFirst({ where: { medicationId, status: 'PENDING' }, orderBy: { createdAt: 'asc' } });
  }
  oldestInTransit(medicationId: number) {
    return this.prisma.medRequest.findFirst({ where: { medicationId, status: 'IN_TRANSIT' }, orderBy: { createdAt: 'asc' } });
  }

  @Cron(CronExpression.EVERY_MINUTE)
  async expireOld() {
    try {
      const old = await this.prisma.medRequest.findMany({ where: { status: 'PENDING', createdAt: { lt: new Date(Date.now() - 30 * 60_000) } } });
      for (const r of old) await this.setStatus(r.id, 'CANCELLED', 'Expirada (>30 min)');
    } catch {
      /* BD no disponible */
    }
  }
}

@Controller('requests')
export class RequestsController {
  constructor(private requests: RequestsService) {}

  @Post() @Roles('NURSE', 'ADMIN')
  create(@CurrentUser() user: any, @Body() dto: CreateRequestDto) {
    return this.requests.create(user.id, dto, 'WEB');
  }

  @Get()
  list(@CurrentUser() user: any, @Query('room') room?: string, @Query('status') status?: string, @Query('mine') mine?: string, @Query('limit') limit?: string) {
    return this.requests.list({ room: room ? Number(room) : undefined, status, userId: mine === 'true' ? user.id : undefined, limit: limit ? Number(limit) : undefined });
  }

  @Patch(':id/cancel')
  cancel(@CurrentUser() user: any, @Param('id', ParseIntPipe) id: number) {
    return this.requests.cancel(id, user);
  }
}
