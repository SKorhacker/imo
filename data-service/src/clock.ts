// All time goes through a Clock so tests can run a full trading day in milliseconds.
export interface Clock {
  now(): number;
}

export const systemClock: Clock = { now: () => Date.now() };

export class FakeClock implements Clock {
  constructor(private t: number) {}
  now() {
    return this.t;
  }
  set(t: number | string) {
    this.t = typeof t === "string" ? Date.parse(t) : t;
  }
  advance(ms: number) {
    this.t += ms;
  }
}
