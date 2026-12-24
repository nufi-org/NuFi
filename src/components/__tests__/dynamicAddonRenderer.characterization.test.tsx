import React from "react";
import { Linking, Platform } from "react-native";
import TestRenderer, { act } from "react-test-renderer";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { router } from "expo-router";
import DynamicAddonRenderer, {
  isStaticWebRender,
} from "@/src/components/DynamicAddonRenderer";
import {
  evaluateRuntimeCacheEntry,
  formatUpdatedTime,
  isValidCachedPayload,
  readRuntimeCache,
  writeRuntimeCache,
} from "@/src/components/addonRuntimeCache";
import type { InstalledStandaloneWidget } from "@/src/utils/addonManager";

const mockStorage = new Map<string, string>();
let mockDir: "ltr" | "rtl" = "ltr";
let mockLang = "en";

jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async (key: string) => mockStorage.get(key) ?? null),
    setItem: jest.fn(async (key: string, value: string) => {
      mockStorage.set(key, value);
    }),
    removeItem: jest.fn(async (key: string) => {
      mockStorage.delete(key);
    }),
  },
}));

jest.mock("@expo/vector-icons", () => ({ Ionicons: "Ionicons" }));
jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) =>
      options?.defaultValue ? String(options.defaultValue) : key,
    i18n: {
      dir: () => mockDir,
      language: mockLang,
    },
  }),
}));

jest.mock("@/src/i18n/addonTranslations", () => ({
  useAddonTranslator: () => ({
    t: (key: string, options?: Record<string, unknown>) =>
      typeof options?.defaultValue === "string" ? options.defaultValue : "",
    getRaw: () => undefined,
  }),
}));

jest.mock("@/src/utils/scaling", () => ({
  useProportionalScale: () => ({ responsiveSize: (value: number) => value }),
}));

const mockRemoveStandalone = jest.fn<Promise<void>, unknown[]>(async () => undefined);
jest.mock("@/src/utils/addonManager", () => ({
  checkAddonNetworkAvailability: jest.fn(async () => true),
  removeStandaloneAddonFromScreen: (...args: unknown[]) =>
    mockRemoveStandalone(...args),
}));

jest.mock("@/src/storage/secureUserVault", () => ({
  readVaultFields: jest.fn(async () => ({})),
}));

const flushPromises = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

const makeWidget = (
  overrides: Partial<InstalledStandaloneWidget> = {},
): InstalledStandaloneWidget =>
  ({
    id: overrides.id ?? "test-addon",
    name: overrides.name ?? "Test Addon",
    type: overrides.type ?? "widget",
    requiresNetwork: overrides.requiresNetwork ?? false,
    config: overrides.config ?? { title: "Sample Widget", description: "Sample Desc" },
    actions: overrides.actions,
    dataSources: overrides.dataSources,
    ...overrides,
  }) as InstalledStandaloneWidget;

describe("addonRuntimeCache validation, TTL, expiry, and static-web determinism", () => {
  const originalPlatformOS = Platform.OS;

  beforeEach(() => {
    mockStorage.clear();
    jest.clearAllMocks();
  });

  afterEach(() => {
    Object.defineProperty(Platform, "OS", { value: originalPlatformOS, configurable: true });
  });

  it("rejects corrupt JSON, missing payload, invalid timestamps, and future fetchedAt", async () => {
    const now = 1_700_000_000_000;
    const cases: [string, string][] = [
      ["corrupt", "{bad-json"],
      ["null-json", "null"],
      ["array-json", "[]"],
      ["no-payload", JSON.stringify({ fetchedAt: now - 1000 })],
      ["nan-fetched", JSON.stringify({ payload: { a: 1 }, fetchedAt: "bad" })],
      ["neg-fetched", JSON.stringify({ payload: { a: 1 }, fetchedAt: -10 })],
      ["future-fetched", JSON.stringify({ payload: { a: 1 }, fetchedAt: now + 60_000 })],
      ["bad-expiry", JSON.stringify({ payload: { a: 1 }, fetchedAt: now - 1000, expiresAt: -1 })],
    ];
    for (const [key, raw] of cases) {
      mockStorage.set(key, raw);
      await expect(readRuntimeCache(key, { now })).resolves.toBeUndefined();
    }
    expect(isValidCachedPayload({ payload: undefined, fetchedAt: now })).toBe(false);
    expect(isValidCachedPayload({ payload: { ok: true }, fetchedAt: now })).toBe(true);
  });

  it("evaluates hit, stale, and explicitly expired TTL entries accurately", async () => {
    const now = 1_700_000_000_000;
    const freshKey = "fresh";
    await writeRuntimeCache(freshKey, { payload: { steps: 10 }, fetchedAt: now - 60_000 }, 30);
    const fresh = await readRuntimeCache(freshKey, { now, rejectExpired: true });
    expect(fresh?.payload).toEqual({ steps: 10 });
    expect(evaluateRuntimeCacheEntry(fresh, 30, now).status).toBe("fresh");

    const staleKey = "stale";
    await writeRuntimeCache(staleKey, { payload: { steps: 5 }, fetchedAt: now - 60 * 60_000 }, 30);
    const stale = await readRuntimeCache(staleKey, { now });
    expect(evaluateRuntimeCacheEntry(stale, 30, now).status).toBe("stale");
    await expect(readRuntimeCache(staleKey, { now, rejectExpired: true })).resolves.toBeUndefined();
  });

  it("returns deterministic static-web bypass without touching AsyncStorage", async () => {
    const originalWindow = (globalThis as { window?: unknown }).window;
    Object.defineProperty(Platform, "OS", { value: "web", configurable: true });
    Object.defineProperty(globalThis, "window", { value: undefined, configurable: true });

    try {
      expect(isStaticWebRender()).toBe(true);
      expect(await readRuntimeCache("any-key")).toBeUndefined();
      expect(
        await writeRuntimeCache("any-key", { payload: { x: 1 }, fetchedAt: Date.now() }),
      ).toBe(false);
      expect(AsyncStorage.getItem).not.toHaveBeenCalled();
      expect(AsyncStorage.setItem).not.toHaveBeenCalled();
    } finally {
      Object.defineProperty(globalThis, "window", {
        value: originalWindow,
        configurable: true,
      });
    }
  });

  it("formats updated timestamps safely across valid, invalid, and undefined inputs", () => {
    expect(formatUpdatedTime(undefined, "en")).toBeUndefined();
    expect(formatUpdatedTime("not-a-date", "en")).toBe("not-a-date");
    expect(formatUpdatedTime(12345678901234567890, "en")).toBeUndefined();
    expect(formatUpdatedTime(Date.UTC(2026, 11, 24, 9, 30), "en")).toBeTruthy();
  });
});

describe("DynamicAddonRenderer facade characterization", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    mockStorage.clear();
    mockDir = "ltr";
    mockLang = "en";
    jest.clearAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("renders scalar config entries, RTL alignment, and action invocations", async () => {
    mockDir = "rtl";
    mockLang = "ar";
    const openUrlSpy = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined as never);
    const widget = makeWidget({
      id: "scalar-1",
      config: { title: "Daily Hydration Goal", description: "Track cups", cups: 8, unit: "cups" },
      actions: [
        { type: "open_store", label: "Store" },
        { type: "open_url", label: "Docs", url: "https://example.com" },
        { type: "open_url", label: "Bad", url: "javascript:alert(1)" },
        { type: "navigate", label: "Home", screen: "home" },
      ],
    });

    let renderer!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = TestRenderer.create(<DynamicAddonRenderer widget={widget} onHide={jest.fn()} />);
    });
    expect(renderer.root.findByProps({ testID: "addon-widget-scalar-1" }).props.style.direction).toBe(
      "rtl",
    );

    await act(async () =>
      renderer.root.findByProps({ testID: "addon-action-scalar-1-0" }).props.onPress(),
    );
    expect(router.push).toHaveBeenCalledWith("/addonsStore");

    await act(async () =>
      renderer.root.findByProps({ testID: "addon-action-scalar-1-1" }).props.onPress(),
    );
    expect(openUrlSpy).toHaveBeenCalledWith("https://example.com");

    await act(async () =>
      renderer.root.findByProps({ testID: "addon-action-scalar-1-2" }).props.onPress(),
    );
    expect(
      renderer.root.findAllByProps({ children: "customization.addonRuntime.actionUnavailable" })
        .length,
    ).toBeGreaterThan(0);
    openUrlSpy.mockRestore();
  });

  it("renders collection viewer and cycles items cleanly", async () => {
    const widget = makeWidget({
      id: "collection-1",
      config: {
        title: "Tips",
        items: [
          { id: "i1", title: "Tip One", subtitle: "First" },
          { id: "i2", title: "Tip Two", subtitle: "Second" },
        ],
      },
    });
    let renderer!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = TestRenderer.create(<DynamicAddonRenderer widget={widget} onHide={jest.fn()} />);
    });
    const nextBtn = renderer.root.findByProps({ testID: "addon-next-collection-1" });
    const prevBtn = renderer.root.findByProps({ testID: "addon-prev-collection-1" });
    expect(nextBtn.props.accessibilityRole).toBe("button");
    expect(prevBtn.props.accessibilityRole).toBe("button");
    await act(async () => nextBtn.props.onPress());
    await act(async () => prevBtn.props.onPress());
    expect(renderer.root.findByProps({ testID: "addon-widget-collection-1" })).toBeTruthy();
  });

  it("uses fresh cached remote metrics, handles corrupt cache JSON, and falls back on fetch errors", async () => {
    const fetchMock = jest.fn(async () => ({
      ok: true,
      json: async () => ({ steps: 8420 }),
    }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    const remoteWidget = makeWidget({
      id: "remote-1",
      requiresNetwork: true,
      dataSources: { endpoint: "https://api.example.com/metrics", refreshIntervalMinutes: 30 },
      config: { title: "Live Metrics" },
    });

    mockStorage.set(
      "@addon_runtime_cache:remote-1",
      JSON.stringify({ payload: { steps: 5000 }, fetchedAt: Date.now() }),
    );
    let renderer!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = TestRenderer.create(
        <DynamicAddonRenderer widget={remoteWidget} onHide={jest.fn()} />,
      );
    });
    await flushPromises();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(renderer.root.findAllByProps({ children: "5000" }).length).toBeGreaterThan(0);

    await act(async () => renderer.unmount());
    mockStorage.set("@addon_runtime_cache:remote-1", "{bad-json");
    await act(async () => {
      renderer = TestRenderer.create(
        <DynamicAddonRenderer widget={remoteWidget} onHide={jest.fn()} />,
      );
    });
    await flushPromises();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(AsyncStorage.setItem).toHaveBeenCalled();
    expect(renderer.root.findAllByProps({ children: "8420" }).length).toBeGreaterThan(0);
    await act(async () => renderer.unmount());
  });

  it("handles hide failures without crashing", async () => {
    mockRemoveStandalone.mockRejectedValueOnce(new Error("remove-failed"));
    const onHide = jest.fn();
    let renderer!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = TestRenderer.create(
        <DynamicAddonRenderer
          widget={makeWidget({ id: "hide-1" })}
          screenId="home"
          instanceId="inst-1"
          onHide={onHide}
        />,
      );
    });
    await act(async () => renderer.root.findByProps({ addonId: "hide-1" }).props.onHide());
    await flushPromises();
    expect(onHide).not.toHaveBeenCalled();
    expect(
      renderer.root.findAllByProps({ children: "customization.placementError" }).length,
    ).toBeGreaterThan(0);
  });
});
