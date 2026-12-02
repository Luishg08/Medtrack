// Demonstrative DHT11 readings. Not real measurements: a deterministic smooth
// pattern quantized to the DHT11 resolution (1 °C, 1 %RH).

export interface DhtReading {
  n: number;
  temperature: number; // °C
  humidity: number; // %RH
}

export const DHT_PERIOD = 2; // seconds between readings (DHT11 allows ≥1 s)
export const DHT_TEMP_RANGE = [20, 30] as const;
export const DHT_HUM_RANGE = [40, 70] as const;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function dhtReading(n: number): DhtReading {
  const t = 24 + 1.6 * Math.sin(n * 0.35) + 0.8 * Math.sin(n * 1.7 + 1);
  const h = 55 + 6 * Math.sin(n * 0.22 + 0.5) + 2 * Math.sin(n * 1.3);
  return {
    n,
    temperature: clamp(Math.round(t), DHT_TEMP_RANGE[0], DHT_TEMP_RANGE[1]),
    humidity: clamp(Math.round(h), DHT_HUM_RANGE[0], DHT_HUM_RANGE[1]),
  };
}
