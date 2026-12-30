import {
  NutritionLabAbortedError,
  NutritionWorkerError,
} from "./errors";

export const NUTRITION_LAB_RUN_TIMEOUT_MS = 45_000;
export const NUTRITION_LAB_MAX_PENDING_RUNS = 2;

export interface NutritionLabRunContext {
  runId: string;
  signal: AbortSignal;
  startedAt: number;
  deadlineAt: number;
}

export interface NutritionLabRunControllerOptions {
  perRunTimeoutMs?: number;
  maxPendingRuns?: number;
  now?: () => number;
}

type AbortReason = "cancelled" | "timeout";

interface ActiveRun {
  runId: string;
  abort: (reason: AbortReason) => void;
  controller: AbortController;
}

interface PendingRun {
  runId: string;
  rejectQueued: (error: unknown) => void;
  run: () => Promise<void>;
}

export class NutritionLabRunController {
  private readonly perRunTimeoutMs: number;
  private readonly maxPendingRuns: number;
  private readonly now: () => number;
  private readonly queue: PendingRun[] = [];
  private active: ActiveRun | null = null;
  private pumping = false;

  constructor(options: NutritionLabRunControllerOptions = {}) {
    this.perRunTimeoutMs =
      options.perRunTimeoutMs ?? NUTRITION_LAB_RUN_TIMEOUT_MS;
    this.maxPendingRuns =
      options.maxPendingRuns ?? NUTRITION_LAB_MAX_PENDING_RUNS;
    this.now = options.now ?? Date.now;
  }

  run<T>(
    runId: string,
    task: (context: NutritionLabRunContext) => Promise<T>,
  ): Promise<T> {
    if (!runId.trim()) {
      return Promise.reject(
        new NutritionWorkerError(
          "ocr_unavailable",
          "A nutrition-label run id is required.",
          { stage: "controller" },
        ),
      );
    }
    const pendingCount = (this.active ? 1 : 0) + this.queue.length;
    if (pendingCount >= this.maxPendingRuns) {
      return Promise.reject(
        new NutritionWorkerError(
          "ocr_budget_exceeded",
          `Nutrition-label queue is full (${this.maxPendingRuns}); wait for the active capture to finish.`,
          { stage: "controller" },
        ),
      );
    }
    return new Promise<T>((resolve, reject) => {
      const entry: PendingRun = {
        runId,
        rejectQueued: reject,
        run: () => this.executeRun({ runId, task, resolve, reject }),
      };
      this.queue.push(entry);
      this.pump();
    });
  }

  cancel(runId?: string): void {
    if (!runId) {
      this.cancelActive();
      this.rejectAllQueued();
      return;
    }
    this.cancelActive({ runId });
    this.rejectQueued({ runId });
  }

  private cancelActive(input: { runId?: string } = {}): void {
    if (!this.active) return;
    if (input.runId && this.active.runId !== input.runId) return;
    this.active.abort("cancelled");
  }

  private rejectAllQueued(): void {
    const queued = this.queue.splice(0);
    for (const entry of queued) {
      entry.rejectQueued(new NutritionLabAbortedError());
    }
  }

  private rejectQueued(input: { runId: string }): void {
    const index = this.queue.findIndex((entry) => entry.runId === input.runId);
    if (index < 0) return;
    const [entry] = this.queue.splice(index, 1);
    entry?.rejectQueued(new NutritionLabAbortedError());
  }

  cancelAll(): void {
    this.cancel();
  }

  isActive(runId: string): boolean {
    return this.active?.runId === runId;
  }

  getPendingCount(): number {
    return (this.active ? 1 : 0) + this.queue.length;
  }

  private pump(): void {
    if (this.pumping) return;
    this.pumping = true;
    void (async () => {
      try {
        while (!this.active && this.queue.length > 0) {
          const entry = this.queue.shift();
          if (entry) await entry.run();
        }
      } finally {
        this.pumping = false;
        if (!this.active && this.queue.length > 0) this.pump();
      }
    })();
  }

  private createAbortError(reason: AbortReason): Error {
    if (reason === "timeout") {
      return new NutritionWorkerError(
        "ocr_timeout",
        `The nutrition-label capture exceeded its ${this.perRunTimeoutMs} ms budget.`,
        { stage: "controller" },
      );
    }
    return new NutritionLabAbortedError();
  }

  private createAbortContext(): {
    controller: AbortController;
    abortPromise: Promise<never>;
    abortWith: (reason: AbortReason) => void;
  } {
    const controller = new AbortController();
    let abortReject: ((error: unknown) => void) | undefined;
    const abortPromise = new Promise<never>((_, rejectAbort) => {
      abortReject = rejectAbort;
    });
    abortPromise.catch(() => undefined);
    const abortWith = (reason: AbortReason): void => {
      if (controller.signal.aborted) return;
      controller.abort(reason);
      abortReject?.(this.createAbortError(reason));
    };
    return { controller, abortPromise, abortWith };
  }

  private async executeRun<T>(input: {
    runId: string;
    task: (context: NutritionLabRunContext) => Promise<T>;
    resolve: (value: T) => void;
    reject: (error: unknown) => void;
  }): Promise<void> {
    const { runId, task, resolve, reject } = input;
    const { controller, abortPromise, abortWith } =
      this.createAbortContext();
    const startedAt = this.now();
    const active: ActiveRun = { runId, abort: abortWith, controller };
    this.active = active;
    const timer = setTimeout(
      () => abortWith("timeout"),
      this.perRunTimeoutMs,
    );
    const taskPromise = Promise.resolve().then(() =>
      task({
        runId,
        signal: controller.signal,
        startedAt,
        deadlineAt: startedAt + this.perRunTimeoutMs,
      }),
    );
    taskPromise.catch(() => undefined);
    try {
      resolve(await Promise.race([taskPromise, abortPromise]));
    } catch (error) {
      reject(error);
    } finally {
      await this.finishRun({ active, timer, taskPromise });
    }
  }

  private async finishRun(input: {
    active: ActiveRun;
    timer: ReturnType<typeof setTimeout>;
    taskPromise: Promise<unknown>;
  }): Promise<void> {
    clearTimeout(input.timer);
    if (this.active === input.active) this.active = null;
    await input.taskPromise.catch(() => undefined);
  }
}
