import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Param,
  ParseIntPipe,
  ConflictException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { IsBoolean, IsIn, IsInt, IsNumber, IsOptional, IsString, MinLength } from 'class-validator';
import * as bcrypt from 'bcryptjs';
import { Roles } from '../auth/decorators';
import { PrismaService } from '../prisma.service';
import { SettingsService } from '../settings.service';
import { SerialService } from '../serial/serial.service';
import { ALLOWED_COMMANDS } from '../common/domain';

class UpdateSettingsDto {
  @IsOptional() @IsBoolean() systemEnabled?: boolean;
  @IsOptional() @IsBoolean() telegramEnabled?: boolean;
}

class ConnectSerialDto {
  @IsString() path: string;
  @IsOptional() @IsInt() baudRate?: number;
}

class SimulatePackageDto {
  @IsString() tag: string;
  @IsOptional() @IsNumber() tempC?: number;
  @IsOptional() @IsNumber() humidity?: number;
}

class CreateUserDto {
  @IsString() @MinLength(2) username: string;
  @IsString() @MinLength(4) password: string;
  @IsString() displayName: string;
  @IsIn(['ADMIN', 'NURSE']) role: 'ADMIN' | 'NURSE';
}

class UpdateUserDto {
  @IsOptional() @IsString() displayName?: string;
  @IsOptional() @IsIn(['ADMIN', 'NURSE']) role?: 'ADMIN' | 'NURSE';
  @IsOptional() @IsBoolean() active?: boolean;
  @IsOptional() @IsString() @MinLength(4) password?: string;
}

const USER_SELECT = {
  id: true,
  username: true,
  displayName: true,
  role: true,
  active: true,
  telegramChatId: true,
  createdAt: true,
};

@Controller('admin')
@Roles('ADMIN')
export class AdminController {
  constructor(
    private prisma: PrismaService,
    private settings: SettingsService,
    private serial: SerialService,
  ) {}

  @Get('settings')
  async getSettings() {
    return {
      ...this.settings.all(),
      serial: await this.settings.get('serial'),
    };
  }

  @Patch('settings')
  async patchSettings(@Body() dto: UpdateSettingsDto) {
    if (dto.systemEnabled !== undefined) {
      await this.settings.set('systemEnabled', dto.systemEnabled);
    }
    if (dto.telegramEnabled !== undefined) {
      await this.settings.set('telegramEnabled', dto.telegramEnabled);
    }
    return this.getSettings();
  }

  @Get('serial/ports')
  listPorts() {
    return this.serial.listPorts();
  }

  @Post('serial/connect')
  connectSerial(@Body() dto: ConnectSerialDto) {
    return this.serial.connect(dto.path, dto.baudRate);
  }

  @Post('serial/disconnect')
  disconnectSerial() {
    return this.serial.disconnect();
  }

  @Post('device/command')
  sendDeviceCommand(@Body() body: Record<string, any>) {
    if (!body || typeof body.cmd !== 'string' || !ALLOWED_COMMANDS.includes(body.cmd)) {
      throw new BadRequestException(`cmd debe ser uno de: ${ALLOWED_COMMANDS.join(', ')}`);
    }
    const sent = this.serial.sendCommand(body);
    return { ok: true, queuedForWifi: !sent };
  }

  @Post('device/simulate')
  simulatePackage(@Body() dto: SimulatePackageDto) {
    return this.serial.simulatePackage(dto);
  }

  @Get('users')
  listUsers() {
    return this.prisma.user.findMany({ select: USER_SELECT, orderBy: { id: 'asc' } });
  }

  @Post('users')
  async createUser(@Body() dto: CreateUserDto) {
    const username = dto.username.trim();
    const exists = await this.prisma.user.findUnique({ where: { username } });
    if (exists) throw new ConflictException('El usuario ya existe');
    const passwordHash = await bcrypt.hash(dto.password, 10);
    return this.prisma.user.create({
      data: { username, passwordHash, displayName: dto.displayName.trim(), role: dto.role },
      select: USER_SELECT,
    });
  }

  @Patch('users/:id')
  async updateUser(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateUserDto) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw new NotFoundException('Usuario no encontrado');
    const data: Record<string, any> = {};
    if (dto.displayName !== undefined) data.displayName = dto.displayName.trim();
    if (dto.role !== undefined) data.role = dto.role;
    if (dto.active !== undefined) data.active = dto.active;
    if (dto.password !== undefined) data.passwordHash = await bcrypt.hash(dto.password, 10);
    return this.prisma.user.update({ where: { id }, data, select: USER_SELECT });
  }
}
