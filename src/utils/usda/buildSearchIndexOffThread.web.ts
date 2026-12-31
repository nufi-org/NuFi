import type { FoodSearchIndex, SearchableFoodInput } from "../foodSearch/indexBuilder";

interface WorkerSuccess {
  kind: "built";
  requestId: number;
  index: FoodSearchIndex;
}

interface WorkerFailure {
  kind: "error";
  requestId: number;
  message: string;
}

type WorkerReply = WorkerSuccess | WorkerFailure;

interface PendingRequest {
  resolve: (index: FoodSearchIndex) => void;
  reject: (error: Error) => void;
}

let worker: Worker | null = null;
let nextRequestId = 1;
const pending = new Map<number, PendingRequest>();

const rejectAllPending = (error: Error): void => {
  for (const request of pending.values()) request.reject(error);
  pending.clear();
};

const disposeWorker = (): void => {
  if (!worker) return;
  worker.terminate();
  worker = null;
};

const handleWorkerMessage = (event: MessageEvent<WorkerReply>): void => {
  const reply = event.data;
  const request = pending.get(reply.requestId);
  if (!request) return;
  pending.delete(reply.requestId);
  if (reply.kind === "built") {
    request.resolve(reply.index);
    return;
  }
  request.reject(new Error(reply.message));
};

const handleWorkerFailure = (event: ErrorEvent): void => {
  rejectAllPending(new Error(event.message || "Search index worker failed"));
  disposeWorker();
};

const ensureWorker = (): Worker => {
  if (worker) return worker;
  worker = new Worker(new URL("./searchIndexWorkerRuntime.ts", import.meta.url));
  worker.onmessage = handleWorkerMessage;
  worker.onerror = handleWorkerFailure;
  return worker;
};

function toTransferableBuffer(bytes: Uint8Array): ArrayBuffer {
  if (bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength) {
    return bytes.buffer as ArrayBuffer;
  }
  return bytes.slice().buffer;
}

export function buildSearchIndexOffThread(
  bytes: Uint8Array,
  addonInputs: SearchableFoodInput[],
  localInputs: SearchableFoodInput[],
): Promise<FoodSearchIndex> {
  const target = ensureWorker();
  const requestId = nextRequestId;
  nextRequestId += 1;
  const buffer = toTransferableBuffer(bytes);
  return new Promise<FoodSearchIndex>((resolve, reject) => {
    pending.set(requestId, { resolve, reject });
    try {
      target.postMessage(
        {
          kind: "build",
          requestId,
          bytes: buffer,
          addonInputs,
          localInputs,
        },
        [buffer],
      );
    } catch (error) {
      pending.delete(requestId);
      reject(error instanceof Error ? error : new Error(String(error)));
    }
  });
}
