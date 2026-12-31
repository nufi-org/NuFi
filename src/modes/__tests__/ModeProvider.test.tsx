import React, { useEffect, useMemo } from "react";
import TestRenderer, { act } from "react-test-renderer";
import { createDefaultModesState } from "../presets";
import { useModesStore } from "../store";
import { ModesProvider } from "../ModeProvider";
import { useModesState, useModeTokens } from "../useModeTokens";
import { STORAGE_KEYS } from "@/src/storage";

const mockMemoryStorage = new Map<string, string>();
let mockLanguage = "en";
let mockResumeHandler: (() => void) | null = null;

jest.mock("@/src/storage", () => ({
  __esModule: true,
  STORAGE_KEYS: {
    MODES_STATE: "MODES_STATE",
    MODES_STATE_QUARANTINE: "MODES_STATE_QUARANTINE",
  },
  default: {
    getItem: (key: string) => mockMemoryStorage.get(key),
    setItem: (key: string, value: string) => {
      mockMemoryStorage.set(key, value);
    },
    removeItem: (key: string) => {
      mockMemoryStorage.delete(key);
    },
  },
}));

jest.mock("@/src/i18n", () => ({
  useSelectedLanguage: () => mockLanguage,
}));

jest.mock("nativewind", () => ({
  useColorScheme: () => ({ colorScheme: "light" }),
}));

jest.mock("react-native-safe-area-context", () => {
  const ReactRef = jest.requireActual<typeof import("react")>("react");
  const MockSafeAreaView = ({ children }: { children?: unknown }) =>
    ReactRef.createElement(
      ReactRef.Fragment,
      null,
      children as React.ReactNode,
    );
  MockSafeAreaView.displayName = "MockSafeAreaView";
  return {
    __esModule: true,
    SafeAreaView: MockSafeAreaView,
    SafeAreaProvider: ({ children }: { children?: unknown }) =>
      ReactRef.createElement(
        ReactRef.Fragment,
        null,
        children as React.ReactNode,
      ),
  };
});

jest.mock("@/src/utils/performance/resumeGuard", () => ({
  subscribeAppResume: (handler: () => void) => {
    mockResumeHandler = handler;
    return () => {
      mockResumeHandler = null;
    };
  },
}));

let snapshot: {
  modeId: string;
  direction: string;
  lineHeightScale: number;
  updatedAt: string;
} | null = null;

function Probe() {
  const state = useModesState();
  const tokens = useModeTokens();
  const view = useMemo(
    () => ({
      modeId: state.modeId,
      direction: tokens.direction,
      lineHeightScale: tokens.lineHeightScale,
      updatedAt: state.updatedAt,
    }),
    [state.modeId, state.updatedAt, tokens.direction, tokens.lineHeightScale],
  );
  useEffect(() => {
    snapshot = view;
  }, [view]);
  return null;
}

describe("ModeProvider runtime sync", () => {
  beforeEach(() => {
    mockMemoryStorage.clear();
    mockLanguage = "en";
    mockResumeHandler = null;
    snapshot = null;
    useModesStore.setState({
      state: createDefaultModesState("2026-01-01T00:00:00.000Z"),
      hydrated: false,
    });
  });

  it("loads migrated storage, rewrites schema, and resolves AR/RTL direction", () => {
    mockLanguage = "ar";
    mockMemoryStorage.set(
      STORAGE_KEYS.MODES_STATE,
      JSON.stringify({ modeId: "precision", updatedAt: "2026-01-02T00:00:00.000Z" }),
    );
    let renderer: TestRenderer.ReactTestRenderer;
    act(() => {
      renderer = TestRenderer.create(
        <ModesProvider>
          <Probe />
        </ModesProvider>,
      );
    });
    expect(snapshot).toMatchObject({
      modeId: "precision",
      direction: "rtl",
    });
    expect(snapshot?.lineHeightScale).toBeGreaterThan(1.4);
    const rewritten = JSON.parse(mockMemoryStorage.get(STORAGE_KEYS.MODES_STATE) ?? "{}");
    expect(rewritten.schemaVersion).toBe(1);
    expect(rewritten.modeId).toBe("precision");
    act(() => {
      renderer!.unmount();
    });
  });

  it("rejects stale storage payloads on resume while applying newer ones", () => {
    mockMemoryStorage.set(
      STORAGE_KEYS.MODES_STATE,
      JSON.stringify({
        schemaVersion: 1,
        modeId: "balanced",
        basePreset: "balanced",
        overrides: { perMode: {} },
        updatedAt: "2026-01-01T00:00:00.000Z",
      }),
    );
    let renderer: TestRenderer.ReactTestRenderer;
    act(() => {
      renderer = TestRenderer.create(
        <ModesProvider>
          <Probe />
        </ModesProvider>,
      );
    });
    act(() => {
      useModesStore.getState().switchMode("fast");
    });
    const localUpdatedAt = useModesStore.getState().state.updatedAt;
    expect(useModesStore.getState().state.modeId).toBe("fast");

    mockMemoryStorage.set(
      STORAGE_KEYS.MODES_STATE,
      JSON.stringify({
        schemaVersion: 1,
        modeId: "precision",
        basePreset: "precision",
        overrides: { perMode: {} },
        updatedAt: "2026-01-01T00:00:00.000Z",
      }),
    );
    act(() => {
      mockResumeHandler?.();
    });
    expect(useModesStore.getState().state.modeId).toBe("fast");
    expect(useModesStore.getState().state.updatedAt).toBe(localUpdatedAt);

    mockMemoryStorage.set(
      STORAGE_KEYS.MODES_STATE,
      JSON.stringify({
        schemaVersion: 1,
        modeId: "medical",
        basePreset: "medical",
        overrides: { perMode: {} },
        updatedAt: "2099-01-01T00:00:00.000Z",
      }),
    );
    act(() => {
      mockResumeHandler?.();
    });
    expect(useModesStore.getState().state.modeId).toBe("medical");
    expect(snapshot?.modeId).toBe("medical");
    act(() => {
      renderer!.unmount();
    });
    expect(mockResumeHandler).toBeNull();
  });

  it("syncs focus-ring and non-drag dataset/style attributes on mode changes", () => {
    const setProperty = jest.fn();
    const removeProperty = jest.fn();
    const root = {
      dataset: {} as Record<string, string>,
      style: { setProperty, removeProperty },
    };
    const previousDocument = (global as { document?: unknown }).document;
    (global as { document?: unknown }).document = { documentElement: root };
    let renderer: TestRenderer.ReactTestRenderer;
    try {
      act(() => {
        renderer = TestRenderer.create(
          <ModesProvider>
            <Probe />
          </ModesProvider>,
        );
      });
      expect(root.dataset).toMatchObject({
        mode: "balanced",
        focusRing: "true",
        nonDragAlternatives: "true",
      });
      expect(setProperty).toHaveBeenCalledWith("--nufi-focus-ring", "#047857");
      expect(setProperty).toHaveBeenCalledWith("--nufi-target-size", "40px");

      act(() => {
        useModesStore.getState().switchMode("medical");
      });
      expect(root.dataset.mode).toBe("medical");
      expect(setProperty).toHaveBeenCalledWith("--nufi-target-size", "48px");
      act(() => {
        renderer!.unmount();
      });
    } finally {
      (global as { document?: unknown }).document = previousDocument;
    }
  });
});
