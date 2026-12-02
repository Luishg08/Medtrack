import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { ScheduleModule } from '@nestjs/schedule';
import { CoreModule } from './core.module';
import { TelegramModule } from './telegram/telegram.module';
import { AuthController, AuthGuard } from './auth/auth';
import { MedicationsController } from './medications/medications';
import { RequestsController } from './requests/requests';
import { LiveController } from './live/live';
import { IotController } from './iot/iot.controller';
import { AdminController } from './admin/admin.controller';

@Module({
  imports: [
    EventEmitterModule.forRoot(),
    ScheduleModule.forRoot(),
    CoreModule,
    TelegramModule,
  ],
  controllers: [
    AuthController,
    MedicationsController,
    RequestsController,
    LiveController,
    IotController,
    AdminController,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: AuthGuard,
    },
  ],
})
export class AppModule {}
