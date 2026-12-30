import { strToU8, zlibSync } from "fflate";
import type { FoodSearchIndex } from "../../foodSearchEngine";
import {
  clearUsdaDerivedCaches,
  getCachedAvailableCategories,
  getCachedUsdaSearchEntry,
  inflateJson,
  loadChunk,
  loadOrReuseSearchIndex,
  loadValidatedSearchIndexRows,
  readAssetBytes,
  resetUsdaDatabaseCache,
  setCachedAvailableCategories,
  setUsdaAssetByteLoader,
} from "../usdaAssetAndChunkLoader";

const encodeJson = (value: unknown): Uint8Array =>
  zlibSync(strToU8(JSON.stringify(value)));

const makeIndex = (id: string, raw: Record<string, unknown>): FoodSearchIndex =>
  ({
    entries: [],
    idToEntry: new Map([[id, { raw }]]),
    tokenList: [],
    tokenMeta: [],
    tokenToEntries: new Map(),
    foldedToTokens: new Map(),
    alStrippedToTokens: new Map(),
  }) as unknown as FoodSearchIndex;

describe("usdaAssetAndChunkLoader", () => {
  afterEach(() => {
    setUsdaAssetByteLoader(null);
    resetUsdaDatabaseCache();
  });

  it("inflates JSON and validates the packed search index payload", async () => {
    expect(inflateJson<{ ok: boolean }>(encodeJson({ ok: true }))).toEqual({
      ok: true,
    });

    const loader = jest.fn(async () =>
      encodeJson([
        [1, 2, "Apple", "تفاحة", [], 52, 0.3, 14, 0.2],
      ]),
    );
    setUsdaAssetByteLoader(loader);
    await expect(loadValidatedSearchIndexRows()).resolves.toEqual([
      [1, 2, "Apple", "تفاحة", [], 52, 0.3, 14, 0.2],
    ]);
    expect(loader).toHaveBeenCalledWith("usda_search_index.bin");

    setUsdaAssetByteLoader(async () => encodeJson({ notAnArray: true }));
    await expect(loadValidatedSearchIndexRows()).rejects.toThrow(
      "Invalid USDA search index payload",
    );
  });

  it("reads node asset bytes when no custom loader is installed", async () => {
    setUsdaAssetByteLoader(null);
    const bytes = await readAssetBytes("usda_search_index.bin");
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes.length).toBeGreaterThan(0);
  });

  it("deduplicates concurrent chunk loads, caches results, and reloads after cache reset", async () => {
    const chunk = {
      "001": ["001", 1, "Milk", "حليب", [], [[1, 5]], []],
    };
    const loader = jest.fn(async () => encodeJson(chunk));
    setUsdaAssetByteLoader(loader);

    const [first, second] = await Promise.all([loadChunk(4), loadChunk(4)]);
    expect(first).toEqual(chunk);
    expect(second).toBe(first);
    expect(loader).toHaveBeenCalledTimes(1);
    expect(loader).toHaveBeenCalledWith("usda_chunk_4.bin");

    await expect(loadChunk(4)).resolves.toBe(first);
    expect(loader).toHaveBeenCalledTimes(1);

    clearUsdaDerivedCaches();
    await loadChunk(4);
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it("rejects invalid chunk payloads and clears the failed in-flight promise for retries", async () => {
    const loader = jest
      .fn<Promise<Uint8Array>, [string]>()
      .mockResolvedValueOnce(encodeJson(["not", "a", "record"]))
      .mockResolvedValueOnce(encodeJson({ ok: { id: "ok" } }));
    setUsdaAssetByteLoader(loader);

    await expect(loadChunk(7)).rejects.toThrow(
      "Invalid USDA chunk payload: usda_chunk_7.bin",
    );
    await expect(loadChunk(7)).resolves.toEqual({ ok: { id: "ok" } });
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it("caches and returns the search index by signature, clearing derived data on signature changes", async () => {
    const builtA = makeIndex("a", { id: "a", name: "Apple" });
    const factoryA = jest.fn(async () => builtA);
    const promiseA = loadOrReuseSearchIndex(factoryA, "sig-a");
    await expect(loadOrReuseSearchIndex(factoryA, "sig-a")).resolves.toBe(builtA);
    await expect(promiseA).resolves.toBe(builtA);
    expect(factoryA).toHaveBeenCalledTimes(1);
    expect(getCachedUsdaSearchEntry("a")).toEqual({ id: "a", name: "Apple" });
    expect(getCachedUsdaSearchEntry("missing")).toBeUndefined();

    const categories = [
      { id: 1, en: "Dairy", ar: "ألبان", icon: "milk", count: 2 },
    ];
    setCachedAvailableCategories(categories);
    expect(getCachedAvailableCategories()).toBe(categories);

    const builtB = makeIndex("b", { id: "b", name: "Bread" });
    const factoryB = jest.fn(async () => builtB);
    await loadOrReuseSearchIndex(factoryB, "sig-b");
    expect(getCachedAvailableCategories()).toBeNull();
    expect(getCachedUsdaSearchEntry("b")).toEqual({ id: "b", name: "Bread" });

    setCachedAvailableCategories(null);
    expect(getCachedAvailableCategories()).toBeNull();
  });

  it("reuses the default signature cache and retries after factory failures", async () => {
    const built = makeIndex("1", { id: "1", name: "Rice" });
    const factory = jest
      .fn<Promise<FoodSearchIndex>, []>()
      .mockRejectedValueOnce(new Error("build failed"))
      .mockResolvedValue(built);

    await expect(loadOrReuseSearchIndex(factory)).rejects.toThrow("build failed");
    expect(getCachedUsdaSearchEntry("1")).toBeUndefined();

    await expect(loadOrReuseSearchIndex(factory)).resolves.toBe(built);
    expect(factory).toHaveBeenCalledTimes(2);
    await expect(loadOrReuseSearchIndex(factory)).resolves.toBe(built);
    expect(factory).toHaveBeenCalledTimes(2);
  });

  it("does not clear newer cached data when an older search index promise rejects late", async () => {
    let rejectOld!: (error: Error) => void;
    const oldPromise = new Promise<FoodSearchIndex>((_, reject) => {
      rejectOld = reject;
    });
    const oldLoad = loadOrReuseSearchIndex(() => oldPromise, "sig-old");
    const oldExpectation = expect(oldLoad).rejects.toThrow("stale failure");

    const newer = makeIndex("new", { id: "new", name: "New" });
    await expect(
      loadOrReuseSearchIndex(async () => newer, "sig-new"),
    ).resolves.toBe(newer);
    rejectOld(new Error("stale failure"));
    await oldExpectation;
    expect(getCachedUsdaSearchEntry("new")).toEqual({
      id: "new",
      name: "New",
    });
  });
});
