import {
  availableStock,
  encodeCommand,
  evaluateInspection,
  normalizeTag,
  parseLine,
  reservedQty,
} from './domain';

describe('Domain logic', () => {
  describe('normalizeTag', () => {
    it('normalizes lowercase, colons, dashes, and compact hex to uppercase space-separated pairs', () => {
      expect(normalizeTag('a1b2c3d4')).toBe('A1 B2 C3 D4');
      expect(normalizeTag('a1:b2:c3:d4')).toBe('A1 B2 C3 D4');
      expect(normalizeTag(' A1-b2  c3-D4 ')).toBe('A1 B2 C3 D4');
      expect(normalizeTag('04 a1 b2 c3 d4 e5 f6')).toBe('04 A1 B2 C3 D4 E5 F6');
    });

    it('returns empty string for nullish or blank inputs', () => {
      expect(normalizeTag(null)).toBe('');
      expect(normalizeTag(undefined)).toBe('');
      expect(normalizeTag('   ')).toBe('');
    });
  });

  describe('evaluateInspection', () => {
    const paracetamol = {
      targetTempC: 24,
      tempToleranceC: 4,
      room: 1,
    };

    it('returns DELIVERED when temp is within tolerance (including boundary)', () => {
      expect(evaluateInspection(paracetamol, 24)).toEqual({
        status: 'DELIVERED',
        reason: null,
        room: 1,
      });
      expect(evaluateInspection(paracetamol, 20)).toEqual({
        status: 'DELIVERED',
        reason: null,
        room: 1,
      });
      expect(evaluateInspection(paracetamol, 28)).toEqual({
        status: 'DELIVERED',
        reason: null,
        room: 1,
      });
    });

    it('returns REVIEW with TEMP_OUT_OF_RANGE when temp is out of tolerance', () => {
      expect(evaluateInspection(paracetamol, 30)).toEqual({
        status: 'REVIEW',
        reason: 'TEMP_OUT_OF_RANGE',
        room: 1,
      });
      expect(evaluateInspection(paracetamol, 18)).toEqual({
        status: 'REVIEW',
        reason: 'TEMP_OUT_OF_RANGE',
        room: 1,
      });
    });

    it('returns REVIEW with UNKNOWN_TAG when medication is missing', () => {
      expect(evaluateInspection(null, 24)).toEqual({
        status: 'REVIEW',
        reason: 'UNKNOWN_TAG',
        room: null,
      });
    });

    it('returns REVIEW with NOT_REQUESTED when medication has no active request', () => {
      expect(evaluateInspection(paracetamol, 24, false)).toEqual({
        status: 'REVIEW',
        reason: 'NOT_REQUESTED',
        room: 1,
      });
    });
  });

  describe('stock availability', () => {
    const requests = [
      { status: 'PENDING', quantity: 2 },
      { status: 'IN_TRANSIT', quantity: 1 },
      { status: 'DELIVERED', quantity: 4 },
      { status: 'REVIEW', quantity: 2 },
      { status: 'CANCELLED', quantity: 3 },
    ];

    it('counts only PENDING and IN_TRANSIT as reserved', () => {
      expect(reservedQty(requests)).toBe(3);
      expect(availableStock(10, requests)).toBe(7);
    });
  });

  describe('serial protocol helpers', () => {
    it('ignores non-JSON lines and parses valid protocol JSON lines', () => {
      expect(parseLine('DEBUG: Sensor initialized')).toBeNull();
      expect(parseLine('   ')).toBeNull();
      expect(parseLine('{"invalid": true}')).toBeNull();
      expect(parseLine('{"type":"telemetry","state":"IDLE"}\r\n')).toEqual({
        type: 'telemetry',
        state: 'IDLE',
      });
    });

    it('encodes commands as single-line JSON terminated by newline', () => {
      expect(encodeCommand({ cmd: 'PING' })).toBe('{"cmd":"PING"}\n');
    });
  });
});
