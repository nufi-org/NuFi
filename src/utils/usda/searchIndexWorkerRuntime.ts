import type { FoodSearchIndex, SearchableFoodInput } from "../foodSearch/indexBuilder";
import { buildUsdaSearchIndexFromBytes } from "./usdaIndexPayload";

interface IndexRequest {
  kind: "build" | "categories";
  jobId: number;
  signature?: string;
  bytes: ArrayBuffer;
  addonInputs: SearchableFoodInput[];
  localInputs: SearchableFoodInput[];
}

interface BuildIndexSuccess {
  kind: "built";
  jobId: number;
  index: FoodSearchIndex;
}

interface CategoryCountsSuccess {
  kind: "categories";
  jobId: number;
  counts: [number, number][];
}

interface BuildIndexFailure {
  kind: "error";
  jobId: number;
  message: string;
}

type WorkerReply = BuildIndexSuccess | CategoryCountsSuccess | BuildIndexFailure;

type WorkerScope = {
  onmessage: ((event: MessageEvent<IndexRequest>) => void) | null;
  postMessage: (message: WorkerReply) => void;
};

const scope = self as unknown as WorkerScope;

let cachedIndex: FoodSearchIndex | null = null;
let cachedKey: string | null = null;

const resolveCachedKey = (request: IndexRequest): string =>
  `${request.signature ?? ""}|bytes:${request.bytes.byteLength}`;

const resolveIndex = (request: IndexRequest): FoodSearchIndex => {
  const key = resolveCachedKey(request);
  if (cachedIndex && cachedKey === key) return cachedIndex;
  const index = buildUsdaSearchIndexFromBytes(
    new Uint8Array(request.bytes),
    request.addonInputs,
    request.localInputs,
  );
  cachedIndex = index;
  cachedKey = key;
  return index;
};

const countCategories = (index: FoodSearchIndex): [number, number][] => {
  const counts = new Map<number, number>();
  for (const entry of index.entries) {
    const categoryId = entry.raw.categoryId;
    if (categoryId > 0) {
      counts.set(categoryId, (counts.get(categoryId) ?? 0) + 1);
    }
  }
  return Array.from(counts.entries());
};

const isIndexRequest = (request: IndexRequest | null): request is IndexRequest => {
  if (!request) return false;
  if (request.kind === "build") return true;
  return request.kind === "categories";
};

scope.onmessage = (event) => {
  const request = event.data;
  if (!isIndexRequest(request)) return;
  try {
    const index = resolveIndex(request);
    if (request.kind === "categories") {
      scope.postMessage({
        kind: "categories",
        jobId: request.jobId,
        counts: countCategories(index),
      });
      return;
    }
    scope.postMessage({
      kind: "built",
      jobId: request.jobId,
      index,
    });
  } catch (error) {
    scope.postMessage({
      kind: "error",
      jobId: request.jobId,
      message: error instanceof Error ? error.message : String(error),
    });
  }
};
