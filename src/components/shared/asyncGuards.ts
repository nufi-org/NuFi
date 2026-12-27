import { recordTelemetry } from "./telemetry";

export interface RequestGuardToken {
  sessionId: string;
  requestId: number;
  correlationId: string;
  signal: AbortSignal;
}

let sessionSequence = 0;
const createSessionId = (prefix: string): string => {
  sessionSequence += 1;
  return `${prefix}-${Date.now().toString(36)}-${sessionSequence.toString(36)}`;
};

export class RequestLifecycleGuard {
  private readonly sessionId: string;
  private latestRequestId = 0;
  private activeController: AbortController | null = null;

  constructor(prefix = "req") {
    this.sessionId = createSessionId(prefix);
  }

  public getSessionId(): string {
    return this.sessionId;
  }

  public begin(): RequestGuardToken {
    if (this.activeController) {
      this.activeController.abort();
      recordTelemetry("async.aborted", { sessionPrefix: this.sessionId.split("-")[0] });
    }
    this.latestRequestId += 1;
    const controller = new AbortController();
    this.activeController = controller;
    const requestId = this.latestRequestId;
    return {
      sessionId: this.sessionId,
      requestId,
      correlationId: `${this.sessionId}:${requestId}`,
      signal: controller.signal,
    };
  }

  public isCurrent(token: RequestGuardToken): boolean {
    const isLatest =
      token.sessionId === this.sessionId &&
      token.requestId === this.latestRequestId &&
      !token.signal.aborted;
    if (!isLatest) {
      recordTelemetry("async.stale_ignored", {
        sessionPrefix: this.sessionId.split("-")[0],
      });
    }
    return isLatest;
  }

  public abortActive(): void {
    if (this.activeController) {
      this.activeController.abort();
      this.activeController = null;
      recordTelemetry("async.aborted", { sessionPrefix: this.sessionId.split("-")[0] });
    }
  }
}

export class IdempotencyLedger {
  private readonly inFlight = new Set<string>();
  private readonly completed = new Map<string, number>();
  private readonly ttlMs: number;

  constructor(ttlMs = 10_000) {
    this.ttlMs = ttlMs;
  }

  private prune(now: number): void {
    this.completed.forEach((expiresAt, key) => {
      if (expiresAt <= now) this.completed.delete(key);
    });
  }

  public claim(key: string): boolean {
    const now = Date.now();
    this.prune(now);
    if (this.inFlight.has(key) || this.completed.has(key)) {
      recordTelemetry("mutation.duplicate_ignored", { scope: key.split(":")[0] || "unknown" });
      return false;
    }
    this.inFlight.add(key);
    return true;
  }

  public complete(key: string): void {
    this.inFlight.delete(key);
    this.completed.set(key, Date.now() + this.ttlMs);
  }

  public release(key: string): void {
    this.inFlight.delete(key);
  }

  public clear(): void {
    this.inFlight.clear();
    this.completed.clear();
  }
}

export const buildIdempotencyKey = (
  scope: string,
  ...parts: (string | number | boolean | null | undefined)[]
): string => {
  const normalized = parts.map((p) => (p === null || p === undefined ? "" : String(p))).join("|");
  return `${scope}:${normalized}`;
};
