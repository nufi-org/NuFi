import {
  NutritionLabAbortedError,
  NutritionWorkerError,
  asOcrEngineError,
} from "./errors";
import type { LocalOcrEngine, OcrRead, OcrScript } from "./types";

export const NUTRITION_LAB_OCR_CALL_TIMEOUT_MS = 15_000;
export const NUTRITION_LAB_MAX_OCR_CALLS = 10;

export interface BudgetedOcrOptions {
  perCallTimeoutMs?: number;
  maxCalls?: number;
  signal?: AbortSignal;
  stage?: string;
}

export interface BudgetedOcrEngine extends LocalOcrEngine {
  getCallCount: () => number;
}

interface InvocationRaceOptions {
  invocation: Promise<OcrRead>;
  perCallTimeoutMs: number;
  signal?: AbortSignal;
  stage: string;
}

const createSignalAbortError = (input: {
  signal: AbortSignal;
  stage: string;
}): Error => {
  if (input.signal.reason === "timeout") {
    return new NutritionWorkerError(
      "ocr_timeout",
      "The local OCR call exceeded the active capture time budget.",
      { stage: input.stage },
    );
  }
  return new NutritionLabAbortedError();
};

const throwIfAborted = (input: {
  signal: AbortSignal | undefined;
  stage: string;
}): void => {
  if (!input.signal?.aborted) return;
  throw createSignalAbortError({
    signal: input.signal,
    stage: input.stage,
  });
};

const createTimeoutPromise = (input: {
  perCallTimeoutMs: number;
  stage: string;
}): {
  promise: Promise<never>;
  cancel: () => void;
} => {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  const promise = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(
      () =>
        reject(
          new NutritionWorkerError(
            "ocr_timeout",
            `The local OCR call exceeded its ${input.perCallTimeoutMs} ms timeout.`,
            { stage: input.stage },
          ),
        ),
      input.perCallTimeoutMs,
    );
  });
  promise.catch(() => undefined);
  return {
    promise,
    cancel: () => clearTimeout(timeoutId),
  };
};

const createAbortPromise = (input: {
  signal: AbortSignal;
  stage: string;
}): {
  promise: Promise<never>;
  cancel: () => void;
} => {
  let rejectAbort: ((error: Error) => void) | undefined;
  const promise = new Promise<never>((_, reject) => {
    rejectAbort = reject;
  });
  const listener = () => {
    rejectAbort?.(createSignalAbortError(input));
  };
  input.signal.addEventListener("abort", listener, { once: true });
  promise.catch(() => undefined);
  return {
    promise,
    cancel: () => input.signal.removeEventListener("abort", listener),
  };
};

const normalizeRaceError = (input: {
  error: unknown;
  signal?: AbortSignal;
  stage: string;
}): Error => {
  const { error, signal, stage } = input;
  if (error instanceof NutritionWorkerError) return error;
  if (error instanceof NutritionLabAbortedError) return error;
  if (signal?.aborted) return createSignalAbortError({ signal, stage });
  if (error instanceof Error && /abort/i.test(`${error.name} ${error.message}`)) {
    return new NutritionLabAbortedError();
  }
  return asOcrEngineError(error, stage);
};

const raceInvocation = async (
  options: InvocationRaceOptions,
): Promise<OcrRead> => {
  const timeout = createTimeoutPromise(options);
  let abort: { promise: Promise<never>; cancel: () => void } | undefined;
  if (options.signal) {
    if (options.signal.aborted) {
      timeout.cancel();
      throw createSignalAbortError({
        signal: options.signal,
        stage: options.stage,
      });
    }
    abort = createAbortPromise({
      signal: options.signal,
      stage: options.stage,
    });
  }
  try {
    const racers: Promise<OcrRead>[] = [options.invocation, timeout.promise];
    if (abort) racers.push(abort.promise);
    return await Promise.race(racers);
  } catch (error) {
    throw normalizeRaceError({
      error,
      signal: options.signal,
      stage: options.stage,
    });
  } finally {
    timeout.cancel();
    abort?.cancel();
  }
};

const startInvocation = (input: {
  engine: LocalOcrEngine;
  imageUri: string;
  region?: Parameters<LocalOcrEngine["recognize"]>[1];
  scripts?: OcrScript[];
}): Promise<OcrRead> => {
  const invocation = Promise.resolve().then(() =>
    input.engine.recognize(input.imageUri, input.region, input.scripts),
  );
  invocation.catch(() => undefined);
  return invocation;
};

export const createBudgetedOcrEngine = (
  engine: LocalOcrEngine,
  options: BudgetedOcrOptions = {},
): BudgetedOcrEngine => {
  const perCallTimeoutMs =
    options.perCallTimeoutMs ?? NUTRITION_LAB_OCR_CALL_TIMEOUT_MS;
  const maxCalls = options.maxCalls ?? NUTRITION_LAB_MAX_OCR_CALLS;
  const stage = options.stage ?? "ocr";
  let callCount = 0;

  const recognize = async (
    imageUri: string,
    region?: Parameters<LocalOcrEngine["recognize"]>[1],
    scripts?: OcrScript[],
  ): Promise<OcrRead> => {
    throwIfAborted({ signal: options.signal, stage });
    callCount += 1;
    if (callCount > maxCalls) {
      throw new NutritionWorkerError(
        "ocr_budget_exceeded",
        `Local OCR call budget exceeded (${maxCalls} calls).`,
        { stage },
      );
    }
    return raceInvocation({
      invocation: startInvocation({ engine, imageUri, region, scripts }),
      perCallTimeoutMs,
      signal: options.signal,
      stage,
    });
  };

  return {
    version: engine.version,
    capabilities: engine.capabilities,
    recognize,
    getCallCount: () => callCount,
  };
};
