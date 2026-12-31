import type { FoodSearchIndex, SearchableFoodInput } from "../foodSearch/indexBuilder";

interface WorkerSuccess {
  kind: "built";
  jobId: number;
  index: FoodSearchIndex;
}

interface WorkerCategoriesSuccess {
  kind: "categories";
  jobId: number;
  counts: [number, number][];
}

interface WorkerFailure {
  kind: "error";
  jobId: number;
  message: string;
}

type WorkerReply = WorkerSuccess | WorkerCategoriesSuccess | WorkerFailure;

interface PendingRequest {
  kind: "build" | "categories";
  resolve: (payload: FoodSearchIndex | [number, number][]) => void;
  reject: (error: Error) => void;
}

let worker: Worker | null = null;
let nextJobId = 1;
const pending = new Map<number, PendingRequest>();

const rejectAllPending = (error: Error): void => {
  for (const request of pending.values()) request.reject(error);
  pending.clear();
};

const disposeWorker = (): void => {
  if (!worker) return;
  worker.onmessage = null;
  worker.onerror = null;
  worker.onmessageerror = null;
  worker.terminate();
  worker = null;
};

export function cleanupSearchIndexWorker(): void {
  rejectAllPending(new Error("Search index worker cleaned up"));
  disposeWorker();
  nextJobId = 1;
}

const handleWorkerMessage = (event: MessageEvent<WorkerReply>): void => {
  const reply = event.data;
  const request = pending.get(reply.jobId);
  if (!request) return;
  pending.delete(reply.jobId);
  if (reply.kind === "error") {
    request.reject(new Error(reply.message));
    return;
  }
  if (reply.kind === "built") {
    if (request.kind !== "build") {
      request.reject(new Error("Search index worker returned an unexpected reply"));
      return;
    }
    request.resolve(reply.index);
    return;
  }
  if (request.kind !== "categories") {
    request.reject(new Error("Search index worker returned an unexpected reply"));
    return;
  }
  request.resolve(reply.counts);
};

const handleWorkerFailure = (event: ErrorEvent): void => {
  rejectAllPending(new Error(event.message || "Search index worker failed"));
  disposeWorker();
};

const handleWorkerMessageError = (): void => {
  rejectAllPending(new Error("Search index worker message failed"));
  disposeWorker();
};

const ensureWorker = (): Worker => {
  if (worker) return worker;
  worker = new Worker(new URL("./searchIndexWorkerRuntime.ts", import.meta.url));
  worker.onmessage = handleWorkerMessage;
  worker.onerror = handleWorkerFailure;
  worker.onmessageerror = handleWorkerMessageError;
  return worker;
};

function toTransferableBuffer(bytes: Uint8Array): ArrayBuffer {
  if (bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength) {
    return bytes.buffer as ArrayBuffer;
  }
  return bytes.slice().buffer;
}

interface PostJobOptions {
  kind: "build" | "categories";
  bytes: Uint8Array;
  addonInputs: SearchableFoodInput[];
  localInputs: SearchableFoodInput[];
  signature?: string;
}

function postJob<TResult>(options: PostJobOptions): Promise<TResult> {
  const { kind, bytes, addonInputs, localInputs, signature } = options;
  const target = ensureWorker();
  const jobId = nextJobId;
  nextJobId += 1;
  const buffer = toTransferableBuffer(bytes);
  return new Promise<TResult>((resolve, reject) => {
    pending.set(jobId, {
      kind,
      resolve: resolve as (payload: FoodSearchIndex | [number, number][]) => void,
      reject,
    });
    try {
      target.postMessage(
        {
          kind,
          jobId,
          signature,
          bytes: buffer,
          addonInputs,
          localInputs,
        },
        [buffer],
      );
    } catch (error) {
      pending.delete(jobId);
      reject(error instanceof Error ? error : new Error(String(error)));
    }
  });
}

const createJobRunner =
  <TResult>(kind: PostJobOptions["kind"]) =>
  (
    bytes: Uint8Array,
    addonInputs: SearchableFoodInput[],
    localInputs: SearchableFoodInput[],
    signature?: string,
  ): Promise<TResult> =>
    postJob<TResult>({
      kind,
      bytes,
      addonInputs,
      localInputs,
      signature,
    });

export const buildSearchIndexOffThread: (
  bytes: Uint8Array,
  addonInputs: SearchableFoodInput[],
  localInputs: SearchableFoodInput[],
  signature?: string,
) => Promise<FoodSearchIndex> = createJobRunner<FoodSearchIndex>("build");

export const buildSearchCategoryCountsOffThread: (
  bytes: Uint8Array,
  addonInputs: SearchableFoodInput[],
  localInputs: SearchableFoodInput[],
  signature: string,
) => Promise<[number, number][]> = createJobRunner<[number, number][]>(
  "categories",
);
