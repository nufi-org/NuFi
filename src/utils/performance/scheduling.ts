type NetworkInformationLike = {
  saveData?: boolean;
  effectiveType?: string;
};

type WindowWithIdle = typeof globalThis & {
  requestIdleCallback?: (
    callback: () => void,
    options?: { timeout?: number },
  ) => number;
  cancelIdleCallback?: (handle: number) => void;
};

const CONSTRAINED_EFFECTIVE_TYPES = new Set(["slow-2g", "2g"]);

type SchedulerLike = {
  yield?: () => Promise<void>;
};

export const yieldToMain = (): Promise<void> => {
  const scheduler = (globalThis as typeof globalThis & {
    scheduler?: SchedulerLike;
  }).scheduler;
  if (scheduler && typeof scheduler.yield === "function") {
    return scheduler.yield().catch(() => undefined);
  }
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
};

export const isConstrainedNetworkFrom = (
  connection: NetworkInformationLike | null | undefined,
): boolean => {
  if (!connection) return false;
  if (connection.saveData === true) return true;
  return Boolean(
    connection.effectiveType &&
      CONSTRAINED_EFFECTIVE_TYPES.has(connection.effectiveType),
  );
};

export const getNetworkInformation = (): NetworkInformationLike | null => {
  if (typeof navigator === "undefined") return null;
  const candidate = navigator as Navigator & {
    connection?: NetworkInformationLike;
  };
  return candidate.connection ?? null;
};

export const isConstrainedNetwork = (): boolean =>
  isConstrainedNetworkFrom(getNetworkInformation());

export interface IdleScheduleOptions {
  timeout?: number;
  skipWhenConstrained?: boolean;
}

export const scheduleIdleTask = (
  task: () => void,
  options: IdleScheduleOptions = {},
): (() => void) => {
  if (options.skipWhenConstrained && isConstrainedNetwork()) {
    return () => undefined;
  }
  const scope = globalThis as WindowWithIdle;
  const run = () => {
    try {
      task();
    } catch {
      // Deferred work must never surface as an unhandled rejection.
    }
  };
  if (typeof scope.requestIdleCallback === "function") {
    const handle = scope.requestIdleCallback(run, {
      timeout: options.timeout ?? 1500,
    });
    return () => {
      scope.cancelIdleCallback?.(handle);
    };
  }
  const handle = setTimeout(run, 0);
  return () => clearTimeout(handle);
};

const scheduleAnimationFrame = (
  callback: () => void,
): (() => void) => {
  if (typeof globalThis.requestAnimationFrame !== "function") {
    callback();
    return () => undefined;
  }
  const handle = globalThis.requestAnimationFrame(callback);
  return () => {
    if (typeof globalThis.cancelAnimationFrame === "function") {
      globalThis.cancelAnimationFrame(handle);
    }
  };
};

export const scheduleAfterInteractions = (
  task: () => void,
  options: IdleScheduleOptions = {},
): (() => void) => {
  if (options.skipWhenConstrained && isConstrainedNetwork()) {
    return () => undefined;
  }
  let cancelled = false;
  let cancelIdle: (() => void) | null = null;
  let cancelTimeout: (() => void) | null = null;
  const cancelFrame = scheduleAnimationFrame(() => {
    if (cancelled) return;
    const handle = setTimeout(() => {
      if (cancelled) return;
      cancelIdle = scheduleIdleTask(task, options);
    }, 0);
    cancelTimeout = () => clearTimeout(handle);
  });
  return () => {
    cancelled = true;
    cancelFrame();
    cancelTimeout?.();
    cancelIdle?.();
  };
};
