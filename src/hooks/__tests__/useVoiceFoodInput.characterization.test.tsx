import React from "react";
import { Platform } from "react-native";
import TestRenderer, { act } from "react-test-renderer";
import {
  useVoiceFoodInput,
  type UseVoiceFoodInputOptions,
} from "../useVoiceFoodInput";
import { EntryTimestampProvider } from "@/src/context/EntryTimestampContext";

const speechListeners: Record<string, ((event?: unknown) => void) | undefined> =
  {};

const mockRequestPermissionsAsync = jest.fn(async () => ({ granted: true }));
const mockSpeechStart = jest.fn();
const mockSpeechStop = jest.fn();
const mockGetInstalledEmbeddedData = jest.fn<Promise<Record<string, unknown>>, [string]>(
  async () => ({}),
);
const mockSearchAllFoods = jest.fn(async (..._args: unknown[]) => ({ data: [] }));
const mockInsertMeal = jest.fn(async (_meal: unknown) => ({
  status: true,
  payload: { id: "voice-meal-42" },
}));
const mockDeleteMealById = jest.fn(async (_id: string) => ({ status: true }));
const mockInvalidateQueries = jest.fn(async (_opts: unknown) => undefined);
const mockSyncUsageSignals = jest.fn();
const mockRouterPush = jest.fn();

jest.mock("expo-router", () => ({
  router: {
    push: (path: string) => mockRouterPush(path),
  },
}));

jest.mock("expo-speech-recognition", () => ({
  ExpoSpeechRecognitionModule: {
    requestPermissionsAsync: () => mockRequestPermissionsAsync(),
    start: (options: unknown) => mockSpeechStart(options),
    stop: () => mockSpeechStop(),
  },
  useSpeechRecognitionEvent: (
    event: string,
    cb: (payload?: unknown) => void,
  ) => {
    speechListeners[event] = cb;
  },
}));

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: {
      language: "en",
      dir: () => "ltr",
    },
  }),
}));

jest.mock("@/src/utils/addonManager", () => ({
  getInstalledEmbeddedData: (category: string) =>
    mockGetInstalledEmbeddedData(category),
}));

jest.mock("@/src/utils/services", () => ({
  insertMeal: (meal: unknown) => mockInsertMeal(meal),
  deleteMealById: (id: string) => mockDeleteMealById(id),
}));

jest.mock("@/src/utils/usdaDatabase", () => ({
  localizeFoodDisplayName: (food: { name?: string }) => food.name ?? "",
  searchAllFoods: (...args: unknown[]) => mockSearchAllFoods(...args),
}));

jest.mock("@/src/query/QueryProvider", () => ({
  _queryClient: {
    invalidateQueries: (opts: unknown) => mockInvalidateQueries(opts),
  },
}));

jest.mock("@/src/store/nutritionSystemStore", () => ({
  useNutritionSystemStore: {
    getState: () => ({
      syncUsageSignals: (...args: unknown[]) => mockSyncUsageSignals(...args),
    }),
  },
}));

type VoiceApi = ReturnType<typeof useVoiceFoodInput>;

const renderVoiceHook = (options?: UseVoiceFoodInputOptions) => {
  let latest!: VoiceApi;
  const Harness = () => {
    latest = useVoiceFoodInput(options);
    return null;
  };
  let renderer!: TestRenderer.ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(
      <EntryTimestampProvider>
        <Harness />
      </EntryTimestampProvider>,
    );
  });
  return {
    get current() {
      return latest;
    },
    unmount: () => {
      act(() => {
        renderer.unmount();
      });
    },
  };
};

const flushAsync = async () => {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
};

class FakeWebSpeechRecognition {
  static latest: FakeWebSpeechRecognition | null = null;
  lang = "en";
  interimResults = false;
  continuous = false;
  maxAlternatives = 1;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript?: string }>> }) => void) | null =
    null;
  onerror: ((event: { error?: string }) => void) | null = null;
  onend: (() => void) | null = null;
  start = jest.fn();
  stop = jest.fn();
  constructor() {
    FakeWebSpeechRecognition.latest = this;
  }
}

describe("useVoiceFoodInput characterization", () => {
  const originalPlatformOS = Platform.OS;
  const originalWindow = (globalThis as { window?: unknown }).window;
  const originalNavigator = (globalThis as { navigator?: unknown }).navigator;
  const originalMediaRecorder = (globalThis as { MediaRecorder?: unknown })
    .MediaRecorder;

  const setPlatformOS = (os: typeof Platform.OS) => {
    Object.defineProperty(Platform, "OS", {
      configurable: true,
      get: () => os,
    });
  };

  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    setPlatformOS("ios");
    FakeWebSpeechRecognition.latest = null;
    Object.keys(speechListeners).forEach((key) => {
      delete speechListeners[key];
    });
    mockGetInstalledEmbeddedData.mockResolvedValue({});
    mockSearchAllFoods.mockResolvedValue({ data: [] });
  });

  afterEach(() => {
    setPlatformOS(originalPlatformOS);
    if (originalWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      Object.defineProperty(globalThis, "window", {
        configurable: true,
        writable: true,
        value: originalWindow,
      });
    }
    if (originalNavigator === undefined) {
      delete (globalThis as { navigator?: unknown }).navigator;
    } else {
      Object.defineProperty(globalThis, "navigator", {
        configurable: true,
        writable: true,
        value: originalNavigator,
      });
    }
    if (originalMediaRecorder === undefined) {
      delete (globalThis as { MediaRecorder?: unknown }).MediaRecorder;
    } else {
      Object.defineProperty(globalThis, "MediaRecorder", {
        configurable: true,
        writable: true,
        value: originalMediaRecorder,
      });
    }
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it("ignores late native result/error/end events after stopListening and cancelFlow", async () => {
    const hook = renderVoiceHook();

    await act(async () => {
      hook.current.startListening();
      await flushAsync();
    });
    expect(hook.current.isListening).toBe(true);

    act(() => {
      speechListeners.result?.({ results: [{ transcript: "apple" }] });
      hook.current.stopListening();
    });
    expect(mockSpeechStop).toHaveBeenCalledTimes(1);
    expect(hook.current.flowState).toBe("transcript_preview");

    // Late events arriving after stop MUST NOT hijack flowState or spokenText
    act(() => {
      speechListeners.result?.({ results: [{ transcript: "ghost food" }] });
      speechListeners.error?.({ error: "network" });
      speechListeners.end?.();
    });
    expect(hook.current.flowState).toBe("transcript_preview");
    expect(hook.current.spokenText).toBe("apple");
    expect(hook.current.errorKind).toBeNull();

    act(() => {
      hook.current.cancelFlow();
    });
    expect(hook.current.flowState).toBe("idle");

    act(() => {
      speechListeners.error?.({ error: "audio-capture" });
    });
    expect(hook.current.flowState).toBe("idle");
    hook.unmount();
  });

  it("ignores repeated and out-of-order native speech events after the first error", async () => {
    const hook = renderVoiceHook();

    await act(async () => {
      hook.current.startListening();
      await flushAsync();
    });
    act(() => {
      speechListeners.result?.({ results: [{ transcript: "apple" }] });
      speechListeners.error?.({ error: "network" });
      speechListeners.end?.();
      speechListeners.error?.({ error: "no-speech" });
      speechListeners.result?.({ results: [{ transcript: "ghost food" }] });
    });

    expect(hook.current.flowState).toBe("error_fallback");
    expect(hook.current.errorKind).toBe("network");
    expect(hook.current.spokenText).toBe("apple");
    hook.unmount();
  });

  it("does not transition back to preview when cancel occurs during a result", async () => {
    const hook = renderVoiceHook();

    await act(async () => {
      hook.current.startListening();
      await flushAsync();
    });
    act(() => {
      speechListeners.result?.({ results: [{ transcript: "apple" }] });
      hook.current.cancelFlow();
      speechListeners.end?.();
      speechListeners.error?.({ error: "network" });
    });

    expect(hook.current.flowState).toBe("idle");
    expect(hook.current.items).toEqual([]);
    hook.unmount();
  });

  it("runs web start/result/silence/stop flow and cleans up stream, recorder, and recognition", async () => {
    setPlatformOS("web");
    const stopTrack = jest.fn();
    const fakeStream = {
      getTracks: () => [{ stop: stopTrack }],
    };
    const fakeRecorderStop = jest.fn();
    const fakeRecorderStart = jest.fn();
    class FakeMediaRecorder {
      state = "recording";
      ondataavailable: ((event: { data: { size: number } }) => void) | null =
        null;
      start = fakeRecorderStart;
      stop = fakeRecorderStop;
    }

    Object.defineProperty(globalThis, "window", {
      configurable: true,
      writable: true,
      value: {
        isSecureContext: true,
        location: { hostname: "localhost" },
        SpeechRecognition: FakeWebSpeechRecognition,
      },
    });
    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      writable: true,
      value: {
        mediaDevices: {
          getUserMedia: jest.fn(async () => fakeStream),
        },
      },
    });
    Object.defineProperty(globalThis, "MediaRecorder", {
      configurable: true,
      writable: true,
      value: FakeMediaRecorder,
    });

    const hook = renderVoiceHook();
    await act(async () => {
      hook.current.startListening();
      await flushAsync();
    });

    expect(hook.current.flowState).toBe("listening");
    expect(fakeRecorderStart).toHaveBeenCalledWith(250);
    const recognition = FakeWebSpeechRecognition.latest!;
    expect(recognition.start).toHaveBeenCalledTimes(1);

    act(() => {
      recognition.onresult?.({
        results: [[{ transcript: "apple" }]],
      });
    });
    expect(hook.current.spokenText).toBe("apple");

    // Advance past silence threshold (2500ms)
    await act(async () => {
      jest.advanceTimersByTime(2500);
      await flushAsync();
    });

    expect(hook.current.flowState).toBe("transcript_preview");
    expect(recognition.stop).toHaveBeenCalledTimes(1);
    expect(fakeRecorderStop).toHaveBeenCalledTimes(1);
    expect(stopTrack).toHaveBeenCalledTimes(1);

    // Late web error after stop is ignored
    act(() => {
      recognition.onerror?.({ error: "network" });
    });
    expect(hook.current.flowState).toBe("transcript_preview");
    expect(hook.current.errorKind).toBeNull();

    hook.unmount();
  });

  it("blocks insecure web origin with https_required error", async () => {
    setPlatformOS("web");
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      writable: true,
      value: {
        isSecureContext: false,
        location: { hostname: "example.com" },
      },
    });

    const hook = renderVoiceHook();
    await act(async () => {
      hook.current.startListening();
      await flushAsync();
    });

    expect(hook.current.flowState).toBe("error_fallback");
    expect(hook.current.errorKind).toBe("https_required");
    expect(hook.current.errorMessage).toBe("voice.httpsRequiredMessage");
    hook.unmount();
  });

  it("handles malformed addon nutrition records safely and invalidates queries on confirm save", async () => {
    mockGetInstalledEmbeddedData.mockResolvedValue({
      bad_addon: {
        config: {
          foods: [
            null,
            123,
            { name: "" },
            {
              id: "addon-kabsa",
              name_en: "Kabsa",
              name_ar: "كبسة",
              calories: Number.NaN,
              protein: -5,
              carbs: "not-a-number",
              fat: undefined,
            },
          ],
        },
      },
    });

    const onSaved = jest.fn();
    const hook = renderVoiceHook({ onSaved });

    await act(async () => {
      hook.current.startListening();
      await flushAsync();
    });

    await act(async () => {
      speechListeners.result?.({ results: [{ transcript: "1 kabsa" }] });
      speechListeners.end?.();
      await flushAsync();
    });

    await act(async () => {
      jest.advanceTimersByTime(1000);
      await flushAsync();
    });

    expect(hook.current.flowState).toBe("review_cards");
    expect(hook.current.items).toHaveLength(1);
    expect(hook.current.items[0].matched_food?.calories).toBe(0);
    expect(hook.current.items[0].matched_food?.carbs).toBe(0);
    expect(hook.current.items[0].matched_food?.fat).toBe(0);

    let releaseInsert!: () => void;
    mockInsertMeal.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          releaseInsert = () =>
            resolve({ status: true, payload: { id: "voice-meal-42" } });
        }),
    );
    await act(async () => {
      const pendingSaves = [
        hook.current.handleConfirmSave(),
        hook.current.handleConfirmSave(),
      ];
      await flushAsync();
      expect(mockInsertMeal).toHaveBeenCalledTimes(1);
      releaseInsert();
      await Promise.all(pendingSaves);
      await flushAsync();
    });

    expect(mockInsertMeal).toHaveBeenCalledTimes(1);
    expect(mockInvalidateQueries).toHaveBeenCalledTimes(5);
    expect(mockSyncUsageSignals).toHaveBeenCalledTimes(1);
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(hook.current.undoState).toEqual({
      mealId: "voice-meal-42",
      itemCount: 1,
      status: "saved",
    });

    await act(async () => {
      await hook.current.handleUndoSave();
      await flushAsync();
    });
    expect(mockDeleteMealById).toHaveBeenCalledWith("voice-meal-42");
    expect(hook.current.undoState?.status).toBe("undone");

    hook.unmount();
  });

  it("maps web media permission errors cleanly", async () => {
    setPlatformOS("web");
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      writable: true,
      value: {
        isSecureContext: true,
        location: { hostname: "localhost" },
      },
    });
    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      writable: true,
      value: {
        mediaDevices: {
          getUserMedia: jest.fn(async () => {
            const err = new Error("denied");
            err.name = "NotAllowedError";
            throw err;
          }),
        },
      },
    });

    const hook = renderVoiceHook();
    await act(async () => {
      hook.current.startListening();
      await flushAsync();
    });

    expect(hook.current.flowState).toBe("error_fallback");
    expect(hook.current.errorKind).toBe("permission_denied");
    hook.unmount();
  });

  it("rejects confirmation without matched items and does not submit", async () => {
    const hook = renderVoiceHook();

    await act(async () => {
      await hook.current.handleConfirmSave();
    });

    expect(hook.current.flowState).toBe("error_fallback");
    expect(hook.current.errorKind).toBe("no_matches");
    expect(mockInsertMeal).not.toHaveBeenCalled();
    hook.unmount();
  });
});
