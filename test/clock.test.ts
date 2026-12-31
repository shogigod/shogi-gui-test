// Formal tests for the elapsed thinking-time clock.
// Expectations come from elapsed-time arithmetic, not implementation output.
import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import { advanceClock, createClock, formatClock, startClock } from "../src/clock";

describe("advance", () => {
  it("does not run before the first move", () => {
    let clock = createClock(1_000);
    expect(clock.started).toBe(false);
    clock = advanceClock(clock, 61_000, "sente");
    expect(clock.senteMs).toBe(0);
    expect(clock.goteMs).toBe(0);
    expect(clock.started).toBe(false);
  });
  it("starts at the first move and charges only the side to move", () => {
    let clock = advanceClock(createClock(0), 60_000, "sente");
    clock = startClock(clock, 60_000);
    expect(clock.started).toBe(true);
    clock = advanceClock(clock, 75_000, "gote");
    expect(clock.senteMs).toBe(0);
    expect(clock.goteMs).toBe(15_000);
    clock = advanceClock(clock, 80_000, "sente");
    expect(clock.senteMs).toBe(5_000);
    expect(clock.goteMs).toBe(15_000);
  });
  it("returning before the first move restores the unstarted zero clock", () => {
    let clock = startClock(createClock(0), 0);
    clock = advanceClock(clock, 30_000, "gote");
    expect(clock.goteMs).toBe(30_000);
    clock = createClock(30_000);
    expect(clock.started).toBe(false);
    clock = advanceClock(clock, 90_000, "sente");
    expect(clock.senteMs).toBe(0);
    expect(clock.goteMs).toBe(0);
  });
  it("charges elapsed time only to the side to move", () => {
    let clock = startClock(createClock(1_000), 1_000);
    clock = advanceClock(clock, 4_000, "sente");
    expect(clock.senteMs).toBe(3_000);
    expect(clock.goteMs).toBe(0);
    clock = advanceClock(clock, 10_000, "gote");
    expect(clock.senteMs).toBe(3_000);
    expect(clock.goteMs).toBe(6_000);
  });
  it("charges nobody when the game is over", () => {
    const clock = advanceClock(startClock(createClock(0), 0), 60_000, null);
    expect(clock.senteMs).toBe(0);
    expect(clock.goteMs).toBe(0);
    expect(clock.lastMs).toBe(60_000);
  });
  it("a backwards reading charges nothing and does not rewind", () => {
    let clock = advanceClock(startClock(createClock(10_000), 10_000), 12_000, "sente");
    clock = advanceClock(clock, 5_000, "sente");
    expect(clock.senteMs).toBe(2_000);
    expect(clock.lastMs).toBe(12_000);
    clock = advanceClock(clock, 13_000, "sente");
    expect(clock.senteMs).toBe(3_000);
  });
  it("accumulators never decrease under any tick sequence", () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            at: fc.nat({ max: 1_000_000 }),
            active: fc.constantFrom("sente" as const, "gote" as const, null),
          }),
          { maxLength: 50 },
        ),
        (ticks) => {
          let clock = startClock(createClock(0), 0);
          for (const tick of ticks) {
            const next = advanceClock(clock, tick.at, tick.active);
            expect(next.senteMs).toBeGreaterThanOrEqual(clock.senteMs);
            expect(next.goteMs).toBeGreaterThanOrEqual(clock.goteMs);
            expect(next.lastMs).toBeGreaterThanOrEqual(clock.lastMs);
            clock = next;
          }
        },
      ),
    );
  });
});

describe("format", () => {
  it("formats m:ss below one hour, truncating partial seconds", () => {
    expect(formatClock(0)).toBe("0:00");
    expect(formatClock(999)).toBe("0:00");
    expect(formatClock(61_500)).toBe("1:01");
    expect(formatClock(599_000)).toBe("9:59");
    expect(formatClock(3_599_999)).toBe("59:59");
  });
  it("formats h:mm:ss at and past one hour", () => {
    expect(formatClock(3_600_000)).toBe("1:00:00");
    expect(formatClock(3_661_000)).toBe("1:01:01");
    expect(formatClock(36_000_000)).toBe("10:00:00");
  });
  it("clamps negative input to zero", () => {
    expect(formatClock(-5_000)).toBe("0:00");
  });
});
