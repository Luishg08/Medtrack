import { Injectable, NotFoundException, ConflictException, Controller, Get, Post, Patch, Delete, Body, Param, Query, ParseIntPipe, BadRequestException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { IsString, IsNumber, IsInt, IsOptional, IsBoolean, Min, Max, IsIn } from 'class-validator';
import { PrismaService } from '../prisma.service';
import { Roles } from '../auth/decorators';
import { normalizeTag, reservedQty } from '../common/domain';

export class CreateMedicationDto {
  @IsString() name: string;
  @IsString() rfidTag: string;
  @IsNumber() targetTempC: number;
  @IsNumber() @Min(0) tempToleranceC: number;
  @IsInt() @IsIn([1, 2]) room: number;
  @IsInt() @Min(0) stock: number;
  @IsOptional() @IsBoolean() active?: boolean;
}
export class UpdateMedicationDto {
  @IsOptional() @IsString() name?: string;
  @IsOptional() @IsString() rfidTag?: string;
  @IsOptional() @IsNumber() targetTempC?: number;
  @IsOptional() @IsNumber() @Min(0) tempToleranceC?: number;
  @IsOptional() @IsInt() @IsIn([1, 2]) room?: number;
  @IsOptional() @IsInt() @Min(0) stock?: number;
  @IsOptional() @IsBoolean() active?: boolean;
}

@Injectable()
export class MedicationsService {
  constructor(private prisma: PrismaService, private events: EventEmitter2) {}

  private decorate(m: any) {
    const reserved = reservedQty(m.requests ?? []);
    const { requests, ...rest } = m;
    return { ...rest, reserved, available: m.stock - reserved };
  }

  async list(opts: { room?: number; includeInactive?: boolean } = {}) {
    const meds = await this.prisma.medication.findMany({
      where: { ...(opts.room ? { room: opts.room } : {}), ...(opts.includeInactive ? {} : { active: true }) },
      include: { requests: { where: { status: { in: ['PENDING', 'IN_TRANSIT'] } }, select: { status: true, quantity: true } } },
      orderBy: { id: 'asc' },
    });
    return meds.map((m) => this.decorate(m));
  }

  async get(id: number) {
    const m = await this.prisma.medication.findUnique({
      where: { id },
      include: { requests: { where: { status: { in: ['PENDING', 'IN_TRANSIT'] } }, select: { status: true, quantity: true } } },
    });
    if (!m) throw new NotFoundException('Medicamento no encontrado');
    return this.decorate(m);
  }

  findByTag(tag: string) {
    const t = normalizeTag(tag);
    return t ? this.prisma.medication.findFirst({ where: { rfidTag: t, active: true } }) : Promise.resolve(null);
  }

  async create(dto: CreateMedicationDto) {
    const rfidTag = normalizeTag(dto.rfidTag);
    if (!rfidTag) throw new BadRequestException('rfidTag inválido');
    if (await this.prisma.medication.findUnique({ where: { rfidTag } })) throw new ConflictException('Ese tag RFID ya existe');
    const m = await this.prisma.medication.create({ data: { ...dto, rfidTag } });
    this.events.emit('medications.changed', { id: m.id });
    return this.get(m.id);
  }

  async update(id: number, dto: UpdateMedicationDto) {
    await this.get(id);
    const data: any = { ...dto };
    if (dto.rfidTag !== undefined) {
      data.rfidTag = normalizeTag(dto.rfidTag);
      const other = await this.prisma.medication.findUnique({ where: { rfidTag: data.rfidTag } });
      if (other && other.id !== id) throw new ConflictException('Ese tag RFID ya existe');
    }
    await this.prisma.medication.update({ where: { id }, data });
    this.events.emit('medications.changed', { id });
    return this.get(id);
  }

  async remove(id: number) {
    await this.get(id);
    await this.prisma.medication.update({ where: { id }, data: { active: false } });
    this.events.emit('medications.changed', { id });
    return { ok: true };
  }
}

@Controller()
export class MedicationsController {
  constructor(private meds: MedicationsService, private prisma: PrismaService) {}

  @Get('medications')
  list(@Query('room') room?: string) {
    const r = room ? Number(room) : undefined;
    if (room && ![1, 2].includes(r)) throw new BadRequestException('room debe ser 1 o 2');
    return this.meds.list({ room: r });
  }

  @Get('rooms/:room/status')
  async roomStatus(@Param('room', ParseIntPipe) room: number) {
    if (![1, 2].includes(room)) throw new BadRequestException('room debe ser 1 o 2');
    const [medications, requests] = await Promise.all([
      this.meds.list({ room }),
      this.prisma.medRequest.findMany({
        where: { room, OR: [{ status: { in: ['PENDING', 'IN_TRANSIT'] } }, { updatedAt: { gt: new Date(Date.now() - 24 * 3600_000) } }] },
        include: { medication: true, requestedBy: { select: { id: true, displayName: true } } },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
    ]);
    return { room, medications, requests };
  }

  @Roles('ADMIN') @Post('medications') create(@Body() dto: CreateMedicationDto) { return this.meds.create(dto); }
  @Roles('ADMIN') @Patch('medications/:id') update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateMedicationDto) { return this.meds.update(id, dto); }
  @Roles('ADMIN') @Delete('medications/:id') remove(@Param('id', ParseIntPipe) id: number) { return this.meds.remove(id); }
}
