import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service';
import { SettingsService } from './settings.service';
import { AuthService } from './auth/auth';
import { MedicationsService } from './medications/medications';
import { RequestsService } from './requests/requests';
import { LiveStateService, StreamService } from './live/live';
import { SerialService } from './serial/serial.service';
import { AutomationsService } from './automations/automations.service';

const SHARED_SERVICES = [
  PrismaService,
  SettingsService,
  AuthService,
  MedicationsService,
  RequestsService,
  LiveStateService,
  StreamService,
  SerialService,
  AutomationsService,
];

@Global()
@Module({
  providers: SHARED_SERVICES,
  exports: SHARED_SERVICES,
})
export class CoreModule {}
