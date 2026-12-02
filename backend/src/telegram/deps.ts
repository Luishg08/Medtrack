/**
 * Punto único de acoplamiento con los servicios del agente 4 (CONTRATO §8).
 * Se resuelven con require perezoso para que este módulo compile y se pruebe
 * aunque los demás módulos aún no existan. Ajustar RUTAS si el agente 4 usa otras.
 */
function load(paths: string[], name: string): any {
  for (const p of paths) {
    try {
      const m = require(p);
      if (m[name]) return m[name];
    } catch {
      /* siguiente */
    }
  }
  return class Missing {};
}

export const MedicationsServiceToken = load(['../medications/medications.service'], 'MedicationsService');
export const RequestsServiceToken = load(['../requests/requests.service'], 'RequestsService');
export const AuthServiceToken = load(['../auth/auth.service'], 'AuthService');
export const SettingsServiceToken = load(['../settings/settings.service'], 'SettingsService');
export const LiveStateServiceToken = load(
  ['../live-state/live-state.service', '../livestate/live-state.service', '../live/live-state.service'],
  'LiveStateService',
);
export const SerialServiceToken = load(['../serial/serial.service'], 'SerialService');
export const PrismaServiceToken = load(['../prisma/prisma.service'], 'PrismaService');
