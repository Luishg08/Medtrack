import { Injectable, OnModuleInit, OnModuleDestroy, Logger, Global, Module } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('Prisma');
  dbOk = false;
  async onModuleInit() {
    try {
      await this.$connect();
      this.dbOk = true;
    } catch (e: any) {
      this.logger.warn('No se pudo conectar a la BD: ' + (e?.message ?? e).toString().split('\n').pop());
    }
  }
  async onModuleDestroy() {
    await this.$disconnect().catch(() => undefined);
  }
}
