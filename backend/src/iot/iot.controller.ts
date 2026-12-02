import { Controller, Post, Body, Headers, UnauthorizedException, HttpCode } from '@nestjs/common';
import { Public } from '../auth/decorators';
import { AutomationsService } from '../automations/automations.service';
import { SerialService } from '../serial/serial.service';

@Controller('iot')
export class IotController {
  constructor(
    private automations: AutomationsService,
    private serial: SerialService,
  ) {}

  @Public()
  @Post('events')
  @HttpCode(200)
  async ingestEvent(
    @Headers('x-device-key') deviceKey: string | undefined,
    @Body() body: Record<string, any>,
  ) {
    const expected = process.env.DEVICE_API_KEY || 'medtrack-dev-key';
    if (!deviceKey || deviceKey !== expected) {
      throw new UnauthorizedException('x-device-key inválida');
    }
    await this.automations.ingest(body, 'wifi');
    return {
      ok: true,
      commands: this.serial.drainWifiCommands(),
    };
  }
}
