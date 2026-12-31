import type { FoodSearchIndex, SearchableFoodInput } from "../foodSearch/indexBuilder";
import { buildUsdaSearchIndexFromBytes } from "./usdaIndexPayload";

interface BuildIndexRequest {
  kind: "build";
  requestId: number;
  bytes: ArrayBuffer;
  addonInputs: SearchableFoodInput[];
  localInputs: SearchableFoodInput[];
}

interface BuildIndexSuccess {
  kind: "built";
  requestId: number;
  index: FoodSearchIndex;
}

interface BuildIndexFailure {
  kind: "error";
  requestId: number;
  message: string;
}

type WorkerScope = {
  onmessage: ((event: MessageEvent<BuildIndexRequest>) => void) | null;
  postMessage: (message: BuildIndexSuccess | BuildIndexFailure) => void;
};

const scope = self as unknown as WorkerScope;

scope.onmessage = (event) => {
  const request = event.data;
  if (!request || request.kind !== "build") return;
  try {
    const index = buildUsdaSearchIndexFromBytes(
      new Uint8Array(request.bytes),
      request.addonInputs,
      request.localInputs,
    );
    scope.postMessage({ kind: "built", requestId: request.requestId, index });
  } catch (error) {
    scope.postMessage({
      kind: "error",
      requestId: request.requestId,
      message: error instanceof Error ? error.message : String(error),
    });
  }
};
