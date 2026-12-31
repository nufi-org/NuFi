import { strToU8, zlibSync } from "fflate";

const encodeJson = (value: unknown): ArrayBuffer =>
  zlibSync(strToU8(JSON.stringify(value))).buffer as ArrayBuffer;

type RuntimeScope = {
  onmessage: ((event: { data: unknown }) => void) | null;
  postMessage: (message: unknown) => void;
};

const installScope = (replies: unknown[]): RuntimeScope => {
  const scope: RuntimeScope = {
    onmessage: null,
    postMessage: (message) => replies.push(message),
  };
  Object.defineProperty(globalThis, "self", {
    value: scope,
    configurable: true,
    writable: true,
  });
  jest.resetModules();
  jest.requireActual("../searchIndexWorkerRuntime");
  return scope;
};

const originalSelf = (globalThis as { self?: unknown }).self;

describe("searchIndexWorkerRuntime", () => {
  afterEach(() => {
    Object.defineProperty(globalThis, "self", {
      value: originalSelf,
      configurable: true,
      writable: true,
    });
  });

  it("replies with compact category counts without cloning the full index", () => {
    const replies: unknown[] = [];
    const scope = installScope(replies);
    const bytes = encodeJson([
      [1, 9, "Apple", "تفاح", [], 52, 0.3, 14, 0.2],
      [2, 9, "Pear", "كمثرى", [], 57, 0.4, 15, 0.1],
    ]);

    scope.onmessage?.({
      data: {
        kind: "categories",
        jobId: 7,
        signature: "sig-a",
        bytes,
        addonInputs: [],
        localInputs: [{ id: "local-1", categoryId: 16, name_en: "Addon" }],
      },
    });

    expect(replies).toEqual([
      {
        kind: "categories",
        jobId: 7,
        counts: [
          [16, 1],
          [9, 2],
        ],
      },
    ]);
  });

  it("returns built indexes, reuses the cached build, and reports failures", () => {
    const replies: unknown[] = [];
    const scope = installScope(replies);
    const bytes = encodeJson([
      [1, 9, "Apple", "تفاح", [], 52, 0.3, 14, 0.2],
    ]);

    scope.onmessage?.({
      data: {
        kind: "build",
        jobId: 1,
        signature: "sig-a",
        bytes,
        addonInputs: [],
        localInputs: [],
      },
    });
    const built = replies[0] as { kind: string; index: { entries: unknown[] } };
    expect(built.kind).toBe("built");
    expect(built.index.entries.length).toBe(1);

    scope.onmessage?.({
      data: {
        kind: "build",
        jobId: 2,
        signature: "sig-a",
        bytes: new ArrayBuffer(bytes.byteLength),
        addonInputs: [],
        localInputs: [],
      },
    });
    const reused = replies[1] as { kind: string; index: { entries: unknown[] } };
    expect(reused.kind).toBe("built");
    expect(reused.index.entries.length).toBe(1);

    scope.onmessage?.({
      data: {
        kind: "categories",
        jobId: 3,
        signature: "sig-bad",
        bytes: new Uint8Array([1, 2, 3]).buffer,
        addonInputs: [],
        localInputs: [],
      },
    });
    expect(replies[2]).toMatchObject({ kind: "error", jobId: 3 });
  });
});
