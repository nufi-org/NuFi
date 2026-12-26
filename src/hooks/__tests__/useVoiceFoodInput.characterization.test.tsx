import React from "react";
import { Platform } from "react-native";
import TestRenderer, { act } from "react-test-renderer";
import {
  useVoiceFoodInput,
  type UseVoiceFoodInputOptions,
} from "../useVoiceFoodInput";
import {
  confirmAndSaveVoiceMeal,
  enrichCatalogWithUsda,
  loadAddonFoods,
  parseTranscriptWithCatalog,
} from "../voiceFoodInput/voiceSavePipeline";
import { EntryTimestampProvider } from "@/src/context/EntryTimestampContext";
import type { VoiceParsedItem } from "@/src/utils/voiceMealParser";

const speechListeners: Record<string, ((event?: unknown) => void) | undefined> =
  {};

const mockRequestPermissionsAsync = jest.fn(async () => ({ granted: true }));
const mockSpeechStart = jest.fn();
const mockSpeechStop = jest.fn();
const mockGetInstalledEmbeddedData = jest.fn<Promise<Record<string, unknown>>, [string]>(
  async () => ({}),
);
const mockSearchAllFoods = jest.fn(async (..._args: unknown[]) => ({ data: [] }));
const mockFetchFoodSearch = jest.fn(async (..._args: unknown[]) => ({
  data: [] as Record<string, unknown>[],
  page: 1,
  hasNextPage: false,
}));
const mockInsertMeal = jest.fn(async (_meal: unknown) => ({
  status: true,
  payload: { id: "voice-meal-42" },
}));
const mockDeleteMealById = jest.fn(async (_id: string) => ({ status: true }));
const mockFetchMeals = jest.fn(async (..._args: unknown[]) => ({
  breakfast: [],
  lunch: [],
  dinner: [],
  meal_4: [],
  meal_5: [],
  meal_6: [],
  snack: [],
  quick_meal: [],
  pre_workout: [],
  post_workout: [],
  drink: [],
  supplements: [],
}));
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
  fetchMeals: (...args: unknown[]) => mockFetchMeals(...args),
  fetchFoodSearch: (...args: unknown[]) => mockFetchFoodSearch(...args),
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

const makeMatchedSaveItem = (
  id: string,
  meal_slot: string,
): VoiceParsedItem => ({
  raw_name: id,
  matched_meal_id: id,
  quantity: 1,
  unit: "piece",
  is_default_quantity: false,
  confidence: 0.9,
  quick_options: [1],
  alternatives: [],
  matched_food: {
    id,
    name: id,
    calories: 100,
    protein: 5,
    carbs: 15,
    fat: 2,
  },
  needs_verification: false,
  meal_slot,
});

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
    mockFetchFoodSearch.mockResolvedValue({
      data: [],
      page: 1,
      hasNextPage: false,
    });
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
            {
              id: { unexpected: "object" },
              name: "Measurement sample",
              measurements: [
                { unit: 0, description: "invalid" },
                { unit: 100, description: "100 g" },
              ],
            },
          ],
        },
      },
    });

    const addonFoods = await loadAddonFoods("en");
    expect(addonFoods[1]).toEqual(
      expect.objectContaining({
        id: "bad_addon_4",
        measurements: [
          expect.objectContaining({ unit: 100, description: "100 g" }),
        ],
      }),
    );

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

  it("shows requesting_permission while awaiting native permission and ignores late denial after cancel", async () => {
    let resolvePermission!: (value: { granted: boolean; canAskAgain?: boolean }) => void;
    mockRequestPermissionsAsync.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolvePermission = resolve;
        }),
    );

    const hook = renderVoiceHook();
    act(() => {
      hook.current.startListening();
    });
    expect(hook.current.flowState).toBe("requesting_permission");

    // Duplicate tap during requesting_permission must not trigger a second prompt
    act(() => {
      hook.current.onMicPress();
    });
    expect(mockRequestPermissionsAsync).toHaveBeenCalledTimes(1);

    // Cancel while prompt is still pending
    act(() => {
      hook.current.cancelFlow();
    });
    expect(hook.current.flowState).toBe("idle");

    await act(async () => {
      resolvePermission({ granted: false, canAskAgain: false });
      await flushAsync();
    });
    expect(hook.current.flowState).toBe("idle");
    hook.unmount();
  });

  it("surfaces permissionCanAskAgain=false when native permission is permanently denied", async () => {
    mockRequestPermissionsAsync.mockImplementationOnce(async () => ({
      granted: false,
      canAskAgain: false,
    }) as { granted: boolean });

    const hook = renderVoiceHook();
    await act(async () => {
      hook.current.startListening();
      await flushAsync();
    });

    expect(hook.current.flowState).toBe("error_fallback");
    expect(hook.current.errorKind).toBe("permission_denied");
    expect(hook.current.permissionCanAskAgain).toBe(false);
    hook.unmount();
  });

  it("reports no_mic_found (not permission_denied) when web mediaDevices and SpeechRecognition are unavailable", async () => {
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
      value: {},
    });

    const hook = renderVoiceHook();
    await act(async () => {
      hook.current.startListening();
      await flushAsync();
    });

    expect(hook.current.flowState).toBe("error_fallback");
    expect(hook.current.errorKind).toBe("no_mic_found");
    hook.unmount();
  });

  it("reports recording_error (not permission_denied) for unknown web media errors", async () => {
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
            const err = new Error("hardware busy");
            err.name = "NotReadableError";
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
    expect(hook.current.errorKind).toBe("recording_error");
    hook.unmount();
  });

  it("supports quiet text input, unit switching, follow-up commands, and voice meal-slot routing", async () => {
    const hook = renderVoiceHook();

    // Opens directly in quiet text editor without requesting microphone permission
    act(() => {
      hook.current.openTextInput();
    });
    expect(hook.current.flowState).toBe("review_cards");
    expect(hook.current.editingTranscript).toBe(true);
    expect(mockRequestPermissionsAsync).not.toHaveBeenCalled();

    // Reparse transcript with explicit meal slot ("for lunch")
    await act(async () => {
      await hook.current.reparseTranscript("for lunch 100g chicken breast");
      await flushAsync();
    });
    expect(hook.current.selectedMealTime).toBe("lunch");
    expect(hook.current.items[0]?.matched_meal_id).toBe("local-chicken");

    // Switch portion/unit using real measurement
    act(() => {
      hook.current.switchItemPortion(0, {
        id: "serving-100",
        type: "serving",
        unit: 100,
        description: "100 g serving",
      });
    });
    expect(hook.current.items[0]?.unit).toBe("serving");
    expect(hook.current.items[0]?.quantity).toBe(1);

    // Apply incremental follow-up edit ("add 1 banana")
    await act(async () => {
      const ok = await hook.current.applyFollowUpCommand("add 1 banana");
      expect(ok).toBe(true);
      await flushAsync();
    });
    expect(hook.current.items.map((i) => i.matched_meal_id)).toEqual([
      "local-chicken",
      "local-banana",
    ]);

    // Save routes to the voice-detected "lunch" slot
    await act(async () => {
      await hook.current.handleConfirmSave();
      await flushAsync();
    });
    expect(mockInsertMeal).toHaveBeenCalledWith(
      expect.objectContaining({ mealTime: "lunch" }),
    );
    hook.unmount();
  });

  it("hydrates repeat-meal requests from saved meal history via fetchMeals", async () => {
    mockFetchMeals.mockResolvedValueOnce({
      breakfast: [
        {
          id: "local-egg",
          name: "Egg, boiled",
          name_en: "Egg, boiled",
          name_ar: "بيض مسلوق",
          multiplier: 1.5,
          energy: 155,
          protein: 12.6,
          carbohydrate: 1.1,
          fat: 10.6,
        } as never,
      ],
      lunch: [],
      dinner: [],
      meal_4: [],
      meal_5: [],
      meal_6: [],
      snack: [],
      quick_meal: [],
      pre_workout: [],
      post_workout: [],
      drink: [],
      supplements: [],
    });

    const hook = renderVoiceHook();
    await act(async () => {
      await hook.current.reparseTranscript("نفس فطور امس");
      await flushAsync();
    });

    expect(mockFetchMeals).toHaveBeenCalledTimes(1);
    expect(hook.current.flowState).toBe("review_cards");
    expect(hook.current.selectedMealTime).toBe("breakfast");
    expect(hook.current.items).toHaveLength(1);
    expect(hook.current.items[0].matched_meal_id).toBe("local-egg");
    expect(hook.current.items[0].quantity).toBe(150);
    expect(mockFetchFoodSearch).not.toHaveBeenCalled();
    hook.unmount();
  });

  it("resolves a saved custom food from the shared search results", async () => {
    mockFetchFoodSearch.mockResolvedValueOnce({
      data: [
        {
          id: "custom-rambutan",
          name: "Rambutan",
          name_en: "Rambutan",
          name_ar: "رامبوتان",
          aliases: ["rambutan fruit"],
          energy: 68,
          protein: 0.9,
          carbohydrate: 16.5,
          fat: 0.2,
          searchMetadata: { rank: 0, fromHistory: true },
        },
      ],
      page: 1,
      hasNextPage: false,
    });

    const result = await parseTranscriptWithCatalog("1 rambutan", "en");

    expect(mockFetchFoodSearch).toHaveBeenCalledWith(
      expect.objectContaining({ searchTerm: "rambutan" }),
    );
    expect(result.items[0]?.matched_meal_id).toBe("custom-rambutan");
    expect(result.unmatched_segments).toEqual([]);
  });

  it.each([
    ["English aliases", "1 pitaya", "en", "pitaya"],
    ["Arabic aliases", "١ فاكهة التنين", "ar", "فاكهة التنين"],
  ])(
    "matches a second-pass candidate by preserved %s",
    async (_label, transcript, language, alias) => {
      mockFetchFoodSearch.mockResolvedValueOnce({
        data: [
          {
            id: `usda-${language}-alias`,
            name: "Prickly pear fruit",
            name_en: "Prickly pear fruit",
            name_ar: "ثمرة الصبار",
            aliases: [alias],
            energy: 41,
            protein: 0.7,
            carbohydrate: 10,
            fat: 0.1,
          },
        ],
        page: 1,
        hasNextPage: false,
      });

      const result = await parseTranscriptWithCatalog(transcript, language);

      expect(result.items[0]?.matched_meal_id).toBe(`usda-${language}-alias`);
      expect(result.unmatched_segments).toEqual([]);
    },
  );

  it("keeps unknown foods unmatched without fabricated nutrition", async () => {
    const result = await parseTranscriptWithCatalog("3 zzqv_unlisted_tuber", "en");

    expect(result.items[0]?.matched_meal_id).toBeNull();
    expect(result.items[0]?.matched_food).toBeNull();
    expect(result.unmatched_segments).toContain("zzqv unlisted tuber");
  });

  it("deduplicates and bounds transcript enrichment searches", async () => {
    await enrichCatalogWithUsda(
      [],
      [
        "unlisted alpha",
        "unlisted alpha ",
        "unlisted beta",
        "unlisted gamma",
        "unlisted delta",
        "unlisted epsilon",
      ],
      "en",
    );

    expect(mockFetchFoodSearch).toHaveBeenCalledTimes(4);
  });

  it("keeps successful enrichment results when another segment search fails", async () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => undefined);
    mockFetchFoodSearch.mockImplementation(async (...args: unknown[]) => {
      const { searchTerm } = args[0] as { searchTerm: string };
      if (searchTerm === "unlisted alpha") {
        throw new Error("search unavailable");
      }
      return {
        data: [
          {
            id: "custom-beta",
            name: "Beta Food",
            name_en: "Beta Food",
            energy: 72,
            protein: 3,
            carbohydrate: 9,
            fat: 2,
          },
          {
            id: "",
            name: "Invalid",
            energy: 0,
            protein: 0,
            carbohydrate: 0,
            fat: 0,
          },
        ],
        page: 1,
        hasNextPage: false,
      };
    });

    try {
      const result = await enrichCatalogWithUsda(
        [],
        ["unlisted alpha", "unlisted beta"],
        "en",
      );

      expect(result.map((food) => food.id)).toEqual(["custom-beta"]);
      expect(mockFetchFoodSearch).toHaveBeenCalledTimes(2);
      expect(warn).toHaveBeenCalledTimes(1);
    } finally {
      warn.mockRestore();
    }
  });

  it("returns save_error after a later meal-slot insert fails without invalidating", async () => {
    mockInsertMeal
      .mockImplementationOnce(async () => ({
        status: true,
        payload: { id: "breakfast-save" },
      }))
      .mockImplementationOnce(async () => {
        throw new Error("Dinner insert failed");
      });

    const result = await confirmAndSaveVoiceMeal({
      items: [
        makeMatchedSaveItem("apple", "breakfast"),
        makeMatchedSaveItem("rice", "dinner"),
      ],
      payload: {
        date: new Date("2026-12-26T12:00:00Z"),
        consumedAt: "2026-12-26T12:00:00.000Z",
      },
      fallbackErrorMessage: "fallback",
    });

    expect(mockInsertMeal).toHaveBeenCalledTimes(2);
    expect(mockInsertMeal.mock.calls.map(([request]) => (request as { mealTime: string }).mealTime))
      .toEqual(["breakfast", "dinner"]);
    expect(result).toEqual({
      ok: false,
      kind: "save_error",
      message: "Dinner insert failed",
    });
    expect(mockInvalidateQueries).not.toHaveBeenCalled();
    expect(mockSyncUsageSignals).not.toHaveBeenCalled();
  });

  it("prefers granulated sugar over sugar-apple fruit for hidden coffee sugar cues", async () => {
    mockSearchAllFoods.mockImplementation(async (...args: unknown[]) => {
      const params = (args[0] ?? {}) as { searchTerm?: string };
      if (params.searchTerm?.toLowerCase().includes("coffee")) {
        return {
          data: [
            {
              id: "usda-coffee",
              name_en: "Coffee, brewed",
              name_ar: "قهوة",
              energy: 2,
              protein: 0.1,
              carbohydrate: 0,
              fat: 0,
            },
          ],
        } as never;
      }
      if (params.searchTerm === "granulated sugar") {
        return {
          data: [
            {
              id: "usda-168175",
              name_en: "Sugar-apples, (sweetsop), raw",
              name_ar: "قشطة",
              energy: 94,
              protein: 2.1,
              carbohydrate: 23.6,
              fat: 0.3,
            },
            {
              id: "usda-169655",
              name_en: "Sugars, granulated",
              name_ar: "سكر أبيض",
              energy: 385,
              protein: 0,
              carbohydrate: 99.8,
              fat: 0,
            },
          ],
        } as never;
      }
      return { data: [] } as never;
    });

    const hook = renderVoiceHook();
    await act(async () => {
      await hook.current.reparseTranscript("1 cup coffee");
      await flushAsync();
    });

    const sugarSuggestion = hook.current.parseResult?.hidden_suggestions?.find(
      (s) => s.id === "hot-drink-sugar",
    );
    expect(sugarSuggestion).toBeDefined();
    expect(sugarSuggestion?.food.id).toBe("usda-169655");
    hook.unmount();
  });
});
