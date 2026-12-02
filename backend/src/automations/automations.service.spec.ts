jest.mock('@nestjs/event-emitter', () => ({
  EventEmitter2: class {},
  OnEvent: () => () => undefined,
}));
jest.mock('@nestjs/schedule', () => ({
  Cron: () => () => undefined,
  CronExpression: { EVERY_MINUTE: '* * * * *', EVERY_HOUR: '0 * * * *' },
}));
jest.mock('../serial/serial.service', () => ({
  SerialService: class {},
}));

import { AutomationsService } from './automations.service';

describe('AutomationsService (protocol & ingestion)', () => {
  const makeMocks = (systemEnabled = true) => {
    const prisma: any = {
      deviceEvent: { create: jest.fn().mockResolvedValue({ id: 1 }) },
      inspection: {
        create: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: 99, ...data })),
        findFirst: jest.fn().mockResolvedValue({ id: 99, rfidTag: 'A1 B2 C3 D4' }),
        update: jest.fn().mockResolvedValue({ id: 99 }),
        count: jest.fn().mockResolvedValue(1),
      },
    };
    const settings: any = {
      cached: jest.fn((k: string) => (k === 'systemEnabled' ? systemEnabled : true)),
    };
    const meds: any = {
      findByTag: jest.fn().mockResolvedValue({
        id: 1,
        name: 'Paracetamol 500 mg',
        rfidTag: 'A1 B2 C3 D4',
        targetTempC: 24,
        tempToleranceC: 4,
        room: 1,
      }),
      list: jest.fn().mockResolvedValue([]),
    };
    const requests: any = {
      oldestPending: jest.fn().mockResolvedValue({ id: 10, medicationId: 1, quantity: 1, room: 1, status: 'PENDING' }),
      oldestInTransit: jest.fn().mockResolvedValue({ id: 10, medicationId: 1, quantity: 1, room: 1, status: 'IN_TRANSIT' }),
      setStatus: jest.fn().mockResolvedValue({ id: 10, status: 'DELIVERED' }),
      recordUnitDelivery: jest.fn().mockResolvedValue({ id: 10, status: 'IN_TRANSIT' }),
    };
    const live: any = {
      currentPackage: null,
      markSeen: jest.fn(),
      applyTelemetry: jest.fn(),
      pushEvent: jest.fn(),
      setPackage: jest.fn((p) => {
        live.currentPackage = p;
      }),
      patchPackage: jest.fn((p) => {
        live.currentPackage = { ...live.currentPackage, ...p };
      }),
      count: jest.fn(),
    };
    const serial: any = { sendCommand: jest.fn() };
    const events: any = { emit: jest.fn() };

    const svc = new AutomationsService(prisma, settings, meds, requests, live, serial, events);
    return { svc, prisma, settings, meds, requests, live, serial, events };
  };

  it('ingests telemetry and updates LiveStateService', async () => {
    const { svc, live } = makeMocks();
    await svc.ingest({ type: 'telemetry', state: 'IDLE', tempC: 24.1 }, 'serial');
    expect(live.markSeen).toHaveBeenCalledWith('serial');
    expect(live.applyTelemetry).toHaveBeenCalledWith({ type: 'telemetry', state: 'IDLE', tempC: 24.1 });
  });

  it('associates RFID_READ with oldest PENDING request and transitions to IN_TRANSIT', async () => {
    const { svc, requests, live } = makeMocks();
    requests.oldestInTransit.mockResolvedValueOnce(null);
    await svc.ingest({ type: 'event', event: 'RFID_READ', data: { tag: 'a1:b2:c3:d4', known: true } }, 'sim');
    expect(requests.oldestPending).toHaveBeenCalledWith(1);
    expect(requests.setStatus).toHaveBeenCalledWith(10, 'IN_TRANSIT');
    expect(live.setPackage).toHaveBeenCalledWith(
      expect.objectContaining({ tag: 'A1 B2 C3 D4', requestId: 10, status: 'IN_PROGRESS', room: 1 }),
    );
  });

  it('requires all units to be scanned before completing a multi-unit request (quantity = 2)', async () => {
    const { svc, prisma, requests } = makeMocks();
    requests.oldestInTransit.mockResolvedValue({ id: 10, medicationId: 1, quantity: 2, room: 2, status: 'IN_TRANSIT' });
    prisma.inspection.count.mockResolvedValueOnce(1);

    await svc.ingest(
      {
        type: 'event',
        event: 'INSPECTION_RESULT',
        data: { tag: 'A1 B2 C3 D4', tempC: 23.5, humidity: 50 },
      },
      'serial',
    );
    expect(requests.recordUnitDelivery).toHaveBeenCalledWith(10, 1);
    expect(requests.setStatus).not.toHaveBeenCalledWith(10, 'DELIVERED', undefined);

    prisma.inspection.count.mockResolvedValueOnce(2);
    await svc.ingest(
      {
        type: 'event',
        event: 'INSPECTION_RESULT',
        data: { tag: 'A1 B2 C3 D4', tempC: 23.5, humidity: 50 },
      },
      'serial',
    );
    expect(requests.recordUnitDelivery).toHaveBeenCalledWith(10, 2);
  });

  it('re-validates INSPECTION_RESULT, creates Inspection, closes request and emits inspection.created', async () => {
    const { svc, prisma, requests, live, events } = makeMocks();
    await svc.ingest(
      {
        type: 'event',
        event: 'INSPECTION_RESULT',
        data: { tag: 'A1 B2 C3 D4', tempC: 23.5, humidity: 50 },
      },
      'wifi',
    );
    expect(prisma.inspection.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          rfidTag: 'A1 B2 C3 D4',
          medicationId: 1,
          requestId: 10,
          status: 'DELIVERED',
          reason: null,
          room: 1,
        }),
      }),
    );
    expect(requests.setStatus).toHaveBeenCalledWith(10, 'DELIVERED', undefined);
    expect(live.count).toHaveBeenCalledWith('room1');
    expect(events.emit).toHaveBeenCalledWith('inspection.created', expect.objectContaining({ id: 99 }));
  });

  it('updates irConfirmed on IR_TRIGGERED and countdownMs on REVIEW_COUNTDOWN', async () => {
    const { svc, prisma, live, events } = makeMocks();
    await svc.ingest({ type: 'event', event: 'IR_TRIGGERED', data: { room: 1, tag: 'A1 B2 C3 D4', detected: true } }, 'sim');
    expect(live.patchPackage).toHaveBeenCalledWith({ irConfirmed: true });
    expect(prisma.inspection.update).toHaveBeenCalledWith({
      where: { id: 99 },
      data: { irConfirmed: true },
      include: { medication: true },
    });
    expect(events.emit).toHaveBeenCalledWith('inspection.created', expect.objectContaining({ id: 99 }));

    await svc.ingest({ type: 'event', event: 'REVIEW_COUNTDOWN', data: { tag: 'A1 B2 C3 D4', ms: 4000, reason: 'TEMP_OUT_OF_RANGE' } }, 'sim');
    expect(live.patchPackage).toHaveBeenCalledWith(expect.objectContaining({ countdownMs: 4000 }));
  });

  it('sends package to REVIEW with reason NOT_REQUESTED when RFID detects a medication without active request', async () => {
    const { svc, prisma, requests, live } = makeMocks();
    requests.oldestInTransit.mockResolvedValueOnce(null);
    requests.oldestPending.mockResolvedValueOnce(null);
    await svc.ingest(
      {
        type: 'event',
        event: 'INSPECTION_RESULT',
        data: { tag: 'A1 B2 C3 D4', tempC: 24, humidity: 50 },
      },
      'serial',
    );
    expect(prisma.inspection.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          rfidTag: 'A1 B2 C3 D4',
          medicationId: 1,
          requestId: null,
          status: 'REVIEW',
          reason: 'NOT_REQUESTED',
          room: 1,
        }),
      }),
    );
    expect(live.count).toHaveBeenCalledWith('review');
  });

  it('discards RFID/inspection events when systemEnabled is false', async () => {
    const { svc, prisma, requests, events } = makeMocks(false);
    await svc.ingest(
      {
        type: 'event',
        event: 'INSPECTION_RESULT',
        data: { tag: 'A1 B2 C3 D4', tempC: 23.5 },
      },
      'serial',
    );
    expect(prisma.deviceEvent.create).not.toHaveBeenCalled();
    expect(prisma.inspection.create).not.toHaveBeenCalled();
    expect(requests.setStatus).not.toHaveBeenCalled();
    expect(events.emit).not.toHaveBeenCalled();
  });
});
