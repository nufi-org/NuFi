import type { FoodSearchIndex } from "../../foodSearch/indexBuilder";
import {
  buildSearchCategoryCountsOffThread,
  buildSearchIndexOffThread,
  cleanupSearchIndexWorker,
} from "../buildSearchIndexOffThread.web";

class FakeWorker {
  static instances: FakeWorker[] = [];

  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  onmessageerror: ((event: MessageEvent) => void) | null = null;
  terminated = false;
  posted: { message: Record<string, unknown>; transfer?: Transferable[] }[] = [];

  constructor(public url: URL) {
    FakeWorker.instances.push(this);
  }

  postMessage(message: Record<string, unknown>, transfer?: Transferable[]) {
    this.posted.push({ message, transfer });
  }

  terminate() {
    this.terminated = true;
  }

  emitReply(data: unknown) {
    this.onmessage?.({ data } as MessageEvent);
  }

  emitError(message: string) {
    this.onerror?.({ message } as ErrorEvent);
  }

  emitMessageError() {
    this.onmessageerror?.({} as MessageEvent);
  }
}

const originalWorker = globalThis.Worker;

describe("buildSearchIndexOffThread web worker lifecycle", () => {
  beforeEach(() => {
    FakeWorker.instances = [];
    globalThis.Worker = FakeWorker as unknown as typeof Worker;
  });

  afterEach(() => {
    cleanupSearchIndexWorker();
    if (originalWorker) {
      globalThis.Worker = originalWorker;
    } else {
      delete (globalThis as { Worker?: typeof Worker }).Worker;
    }
  });

  it("reuses one worker, tags jobs, and transfers zero-copy index buffers", async () => {
    const fullBytes = new Uint8Array([1, 2, 3, 4]);
    const composed = new Uint8Array([9, 1, 2, 3, 9]);
    const subarray = composed.subarray(1, 4);
    const fakeIndex = {
      entries: [],
      idToEntry: new Map(),
    } as unknown as FoodSearchIndex;

    const buildPromise = buildSearchIndexOffThread(fullBytes, [], [], "sig-a");
    const categoryPromise = buildSearchCategoryCountsOffThread(
      subarray,
      [],
      [],
      "sig-a",
    );
    expect(FakeWorker.instances).toHaveLength(1);
    const worker = FakeWorker.instances[0];
    expect(worker.url.pathname).toContain("searchIndexWorkerRuntime.ts");
    expect(worker.posted).toHaveLength(2);
    expect(worker.posted[0].message).toMatchObject({
      kind: "build",
      jobId: 1,
      signature: "sig-a",
    });
    expect(worker.posted[0].transfer?.[0]).toBe(fullBytes.buffer);
    expect(worker.posted[1].message).toMatchObject({
      kind: "categories",
      jobId: 2,
      signature: "sig-a",
    });
    expect(worker.posted[1].transfer?.[0]).not.toBe(composed.buffer);
    expect(Array.from(new Uint8Array(worker.posted[1].transfer?.[0] as ArrayBuffer))).toEqual([
      1, 2, 3,
    ]);

    worker.emitReply({ kind: "built", jobId: 1, index: fakeIndex });
    worker.emitReply({ kind: "categories", jobId: 2, counts: [[9, 2]] });
    await expect(buildPromise).resolves.toBe(fakeIndex);
    await expect(categoryPromise).resolves.toEqual([[9, 2]]);
  });

  it("rejects worker error replies and mismatched reply kinds", async () => {
    const failed = buildSearchIndexOffThread(new Uint8Array([1]), [], []);
    const mismatch = buildSearchIndexOffThread(new Uint8Array([1]), [], []);
    const failedExpectation = expect(failed).rejects.toThrow("decode failed");
    const mismatchExpectation = expect(mismatch).rejects.toThrow("unexpected reply");
    const worker = FakeWorker.instances[0];
    worker.emitReply({ kind: "error", jobId: 1, message: "decode failed" });
    worker.emitReply({ kind: "categories", jobId: 2, counts: [] });

    await failedExpectation;
    await mismatchExpectation;
  });

  it("rejects pending jobs and disposes the worker on message errors", async () => {
    const pending = buildSearchIndexOffThread(new Uint8Array([1]), [], []);
    const pendingExpectation = expect(pending).rejects.toThrow("message failed");
    const worker = FakeWorker.instances[0];
    worker.emitMessageError();
    await pendingExpectation;
    expect(worker.terminated).toBe(true);
    expect(worker.onmessage).toBeNull();
    expect(worker.onerror).toBeNull();
    expect(worker.onmessageerror).toBeNull();

    const next = buildSearchIndexOffThread(new Uint8Array([1]), [], []);
    const nextExpectation = expect(next).rejects.toThrow("crashed");
    expect(FakeWorker.instances).toHaveLength(2);
    FakeWorker.instances[1].emitError("crashed");
    await nextExpectation;
    expect(FakeWorker.instances[1].terminated).toBe(true);
  });

  it("rejects pending work and terminates the worker on explicit cleanup", async () => {
    const pending = buildSearchIndexOffThread(new Uint8Array([1]), [], []);
    const pendingExpectation = expect(pending).rejects.toThrow("cleaned up");
    const worker = FakeWorker.instances[0];
    cleanupSearchIndexWorker();
    await pendingExpectation;
    expect(worker.terminated).toBe(true);
  });
});
