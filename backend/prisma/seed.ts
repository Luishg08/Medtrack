import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import 'dotenv/config';

const prisma = new PrismaClient();

async function main() {
  const users = [
    { username: 'admin', password: 'admin123', role: 'ADMIN' as const, displayName: 'Administrador' },
    { username: 'enfermera1', password: 'enfermera123', role: 'NURSE' as const, displayName: 'Enfermera 1' },
    { username: 'enfermera2', password: 'enfermera123', role: 'NURSE' as const, displayName: 'Enfermera 2' },
  ];
  for (const u of users) {
    const passwordHash = await bcrypt.hash(u.password, 10);
    await prisma.user.upsert({
      where: { username: u.username },
      update: { passwordHash, role: u.role, displayName: u.displayName, active: true },
      create: { username: u.username, passwordHash, role: u.role, displayName: u.displayName },
    });
  }
  const meds = [
    { rfidTag: 'D6 90 16 9E', name: 'Loratadina 45g (Rojo)', targetTempC: 24, tempToleranceC: 4, room: 1, stock: 10 },
    { rfidTag: 'F7 9B 2E 00', name: 'Amoxicilina 25g (Verde)', targetTempC: 24, tempToleranceC: 4, room: 2, stock: 10 },
    { rfidTag: '06 D6 F0 06', name: 'Acetaminofen 15g (Morado)', targetTempC: 24, tempToleranceC: 4, room: 1, stock: 10 },
    { rfidTag: 'FF 62 10 28', name: 'Ibuprofeno 35g (Rojo)', targetTempC: 24, tempToleranceC: 4, room: 2, stock: 10 },
  ];
  const validTags = meds.map((m) => m.rfidTag);
  // Eliminar medicamentos antiguos que no pertenezcan a los 4 oficiales
  await prisma.medRequest.deleteMany({
    where: { medication: { rfidTag: { notIn: validTags } } },
  });
  await prisma.inspection.updateMany({
    where: { medication: { rfidTag: { notIn: validTags } } },
    data: { medicationId: null },
  });
  await prisma.medication.deleteMany({
    where: { rfidTag: { notIn: validTags } },
  });
  for (const m of meds) {
    await prisma.medication.upsert({
      where: { rfidTag: m.rfidTag },
      update: {
        name: m.name,
        targetTempC: m.targetTempC,
        tempToleranceC: m.tempToleranceC,
        room: m.room,
        active: true,
      },
      create: m,
    });
  }
  const settings: Record<string, any> = {
    systemEnabled: true,
    telegramEnabled: true,
    serial: { path: process.env.SERIAL_PORT || 'SIM', baudRate: Number(process.env.SERIAL_BAUD || 115200), autoConnect: true },
  };
  for (const [key, value] of Object.entries(settings)) {
    await prisma.setting.upsert({ where: { key }, update: {}, create: { key, value } });
  }
  console.log('Seed OK');
}

main().finally(() => prisma.$disconnect());
