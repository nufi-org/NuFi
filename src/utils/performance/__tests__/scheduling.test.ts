import {
  isConstrainedNetworkFrom,
  scheduleIdleTask,
} from "../scheduling";

describe("performance scheduling", () => {
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it("detects Save-Data and slow network classes", () => {
    expect(isConstrainedNetworkFrom(null)).toBe(false);
    expect(isConstrainedNetworkFrom({})).toBe(false);
    expect(isConstrainedNetworkFrom({ effectiveType: "4g" })).toBe(false);
    expect(isConstrainedNetworkFrom({ effectiveType: "3g" })).toBe(false);
    expect(isConstrainedNetworkFrom({ effectiveType: "2g" })).toBe(true);
    expect(isConstrainedNetworkFrom({ effectiveType: "slow-2g" })).toBe(true);
    expect(
      isConstrainedNetworkFrom({ effectiveType: "4g", saveData: true }),
    ).toBe(true);
  });

  it("skips deferred work on constrained networks without throwing", () => {
    const originalConnection = Object.getOwnPropertyDescriptor(
      globalThis,
      "navigator",
    );
    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: { connection: { saveData: true } },
    });
    const task = jest.fn();
    try {
      const cancel = scheduleIdleTask(task, { skipWhenConstrained: true });
      cancel();
      expect(task).not.toHaveBeenCalled();
    } finally {
      if (originalConnection) {
        Object.defineProperty(globalThis, "navigator", originalConnection);
      }
    }
  });

  it("runs idle work and swallows task failures", () => {
    jest.useFakeTimers();
    const task = jest.fn();
    scheduleIdleTask(task);
    jest.runOnlyPendingTimers();
    expect(task).toHaveBeenCalledTimes(1);

    expect(() => {
      scheduleIdleTask(() => {
        throw new Error("deferred failure");
      });
      jest.runOnlyPendingTimers();
    }).not.toThrow();
  });
});
