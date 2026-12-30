import { createResumeGuard } from "../resumeGuard";

describe("resume guard", () => {
  it("fires only after a background transition and deduplicates active events", () => {
    let now = 1000;
    const guard = createResumeGuard({ minIntervalMs: 500, now: () => now });
    expect(guard.markActive()).toBe(false);
    expect(guard.markBackground()).toBe(true);
    expect(guard.markBackground()).toBe(false);
    expect(guard.markActive()).toBe(true);
    expect(guard.markActive()).toBe(false);
    expect(guard.isBackground()).toBe(false);
  });

  it("coalesces rapid background/active flaps inside the interval", () => {
    let now = 1000;
    const guard = createResumeGuard({ minIntervalMs: 750, now: () => now });
    guard.markBackground();
    expect(guard.markActive()).toBe(true);
    now = 1200;
    guard.markBackground();
    expect(guard.markActive()).toBe(false);
    now = 1800;
    guard.markBackground();
    expect(guard.markActive()).toBe(true);
  });
});
