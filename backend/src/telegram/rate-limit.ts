/** Ventana deslizante simple por chat. */
export class RateLimiter {
  private hits = new Map<string, number[]>();
  private warned = new Map<string, number>();
  constructor(
    private readonly max: number,
    private readonly windowMs: number,
  ) {}

  allow(key: string, now = Date.now()): boolean {
    const arr = (this.hits.get(key) ?? []).filter((t) => now - t < this.windowMs);
    if (arr.length >= this.max) {
      this.hits.set(key, arr);
      return false;
    }
    arr.push(now);
    this.hits.set(key, arr);
    return true;
  }

  /** Evita avisar de bloqueo en cada mensaje: una vez por ventana. */
  shouldWarn(key: string, now = Date.now()): boolean {
    const last = this.warned.get(key) ?? 0;
    if (now - last < this.windowMs) return false;
    this.warned.set(key, now);
    return true;
  }
}
