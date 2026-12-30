import React from "react";
import { Alert } from "react-native";
import TestRenderer, { act } from "react-test-renderer";
import SearchBar from "./index";
import { VoiceMicButton } from "@/src/components/VoiceMicButton";
import {
  EntryTimestampProvider,
  useEntryTimestamp,
} from "@/src/context/EntryTimestampContext";
import { MealTime } from "@/src/screens/home/types";

const speechListeners: Record<string, ((event?: unknown) => void)[]> = {};
let latestVoiceModalProps: Record<string, unknown> | null = null;

const mockRequestPermissionsAsync = jest.fn(async () => ({ granted: true }));
const mockSpeechStart = jest.fn();
const mockSpeechStop = jest.fn();
const mockGetInstalledEmbeddedData = jest.fn(async (_category: string) => ({}));
const mockInsertMeal = jest.fn(async (_meal: unknown) => ({
  status: true,
  payload: { id: "meal-searchbar-1" },
}));
const mockDeleteMealById = jest.fn(async (_id: string) => ({ status: true }));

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
    const ReactActual = jest.requireActual("react") as typeof React;
    ReactActual.useEffect(() => {
      if (!speechListeners[event]) {
        speechListeners[event] = [];
      }
      speechListeners[event].push(cb);
      return () => {
        speechListeners[event] = speechListeners[event].filter(
          (listener) => listener !== cb,
        );
      };
    }, [event, cb]);
  },
}));

jest.mock("@expo/vector-icons", () => ({
  Ionicons: () => null,
}));

jest.mock("@expo/vector-icons/Ionicons", () => () => null);

jest.mock("expo-router", () => ({
  router: {
    push: jest.fn(),
  },
}));

jest.mock("nativewind", () => ({
  useColorScheme: () => ({ colorScheme: "light" }),
}));

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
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

jest.mock("@/src/query/QueryProvider", () => ({
  _queryClient: {
    invalidateQueries: jest.fn(async () => undefined),
  },
}));

jest.mock("@/src/store/nutritionSystemStore", () => ({
  useNutritionSystemStore: {
    getState: () => ({
      syncUsageSignals: jest.fn(),
    }),
  },
}));

let latestVoiceUndoProps: {
  undoState: { mealId: string; itemCount: number; status: string } | null;
  onUndo: () => void;
  onDismiss: () => void;
} | null = null;
const mountedRenderers: TestRenderer.ReactTestRenderer[] = [];

const mount = (element: React.ReactElement) => {
  let renderer!: TestRenderer.ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(element);
  });
  mountedRenderers.push(renderer);
  return renderer;
};

jest.mock("@/src/components/VoicePreviewModal", () => ({
  VoicePreviewModal: (props: {
    visible: boolean;
    flowState: string;
    spokenText: string;
    errorKind?: string | null;
    errorMessage?: string;
    targetMealLabel?: string;
    onCancel?: () => void;
    onConfirmSave?: () => void;
    onManualSearch?: () => void;
  }) => {
    latestVoiceModalProps = props as unknown as Record<string, unknown>;
    const ReactActual = jest.requireActual("react");
    const { View } = jest.requireActual("react-native");
    return props.visible
      ? ReactActual.createElement(View, {
          testID: "voice-preview-modal",
          accessibilityLabel: `${props.flowState}:${props.spokenText}`,
        })
      : null;
  },
}));

jest.mock("@/src/components/VoicePreviewModal/VoiceUndoToast", () => ({
  VoiceUndoToast: (props: {
    undoState: { mealId: string; itemCount: number; status: string } | null;
    onUndo: () => void;
    onDismiss: () => void;
  }) => {
    latestVoiceUndoProps = props;
    const ReactActual = jest.requireActual("react");
    const { View } = jest.requireActual("react-native");
    return props.undoState
      ? ReactActual.createElement(View, {
          testID: "voice-undo-toast",
          accessibilityLabel: `${props.undoState.status}:${props.undoState.mealId}`,
        })
      : null;
  },
}));

jest.mock("./FoodCategoryFilterModal", () => () => null);

jest.mock("@/src/utils/scaling", () => ({
  useProportionalScale: () => ({
    responsiveSize: (value: number) => value,
  }),
}));

jest.mock("@/src/utils/usdaDatabase", () => ({
  getStaticFoodCategories: () => [],
  localizeFoodDisplayName: (food: { name?: string }) => food.name ?? "",
  searchAllFoods: jest.fn(async () => ({ data: [] })),
}));

const emitSpeechEvent = (event: string, payload?: unknown) => {
  (speechListeners[event] ?? []).forEach((cb) => cb(payload));
};

const flushAsync = async () => {
  await Promise.resolve();
  await Promise.resolve();
};

function mountVoiceSearchBar(params: {
  onVoiceSaved: () => void;
  onVoiceManualSearch: () => void;
}) {
  return mount(
    <EntryTimestampProvider>
      <SearchBar
        onChangeText={jest.fn()}
        showVoiceButton
        targetMealTime={MealTime.Lunch}
        targetMealLabel="Lunch"
        preserveTimestampOnVoiceExit
        onVoiceSaved={params.onVoiceSaved}
        onVoiceManualSearch={params.onVoiceManualSearch}
      />
    </EntryTimestampProvider>,
  );
}

async function startAndEmitVoiceTranscript(root: TestRenderer.ReactTestInstance): Promise<void> {
  const voiceButton = root.findByProps({ testID: "foods-voice-input-btn" });
  await act(async () => {
    await voiceButton.props.onPress();
  });
  await act(async () => {
    emitSpeechEvent("result", { results: [{ transcript: "apple" }] });
    emitSpeechEvent("end");
    await flushAsync();
  });
}

async function advanceVoiceTimers(): Promise<void> {
  await act(async () => {
    jest.advanceTimersByTime(1000);
    await flushAsync();
  });
}

async function confirmVoiceSave(): Promise<void> {
  await act(async () => {
    const confirm = latestVoiceModalProps?.onConfirmSave as (() => Promise<void> | void) | undefined;
    await confirm?.();
    await flushAsync();
  });
}

function expectVoiceSaveOutcome(onVoiceSaved: jest.Mock, router: { push: jest.Mock }): void {
  expect(mockInsertMeal).toHaveBeenCalledWith(expect.objectContaining({ mealTime: MealTime.Lunch }));
  expect(onVoiceSaved).toHaveBeenCalledTimes(1);
  expect(router.push).not.toHaveBeenCalled();
}

function expectToastAndUndo(): void {
  const toast = mountedRenderers[0].root.findByProps({ testID: "voice-undo-toast" });
  expect(toast.props.accessibilityLabel).toBe("saved:meal-searchbar-1");
}

async function triggerVoiceUndo(): Promise<void> {
  await act(async () => {
    await latestVoiceUndoProps?.onUndo();
    await flushAsync();
  });
}

function expectUndoneOutcome(): void {
  expect(mockDeleteMealById).toHaveBeenCalledWith("meal-searchbar-1");
  expect(latestVoiceUndoProps?.undoState?.status).toBe("undone");
  act(() => {
    latestVoiceUndoProps?.onDismiss();
  });
  expect(latestVoiceUndoProps?.undoState).toBeNull();
}

async function triggerManualSearchFallback(): Promise<void> {
  await act(async () => {
    const manual = latestVoiceModalProps?.onManualSearch as (() => void) | undefined;
    manual?.();
    jest.advanceTimersByTime(50);
  });
}

function expectManualSearchOutcome(onVoiceManualSearch: jest.Mock, router: { push: jest.Mock }): void {
  expect(onVoiceManualSearch).toHaveBeenCalledTimes(1);
  expect(router.push).not.toHaveBeenCalled();
}

const TimestampProbe = ({
  onReady,
}: {
  onReady: (api: ReturnType<typeof useEntryTimestamp>) => void;
}) => {
  const api = useEntryTimestamp();
  React.useEffect(() => {
    onReady(api);
  });
  return null;
};

describe("SearchBar voice input button", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    latestVoiceModalProps = null;
    latestVoiceUndoProps = null;
    Object.keys(speechListeners).forEach((key) => {
      delete speechListeners[key];
    });
  });

  afterEach(() => {
    while (mountedRenderers.length > 0) {
      const renderer = mountedRenderers.pop();
      act(() => {
        renderer?.unmount();
      });
    }
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it("hides the voice button when showVoiceButton is omitted", () => {
    const renderer = mount(
      <EntryTimestampProvider>
        <SearchBar onChangeText={jest.fn()} />
      </EntryTimestampProvider>,
    );

    const matches = renderer.root.findAllByProps({
      testID: "foods-voice-input-btn",
    });
    expect(matches).toHaveLength(0);
  });

  it("shares voice state machine and opens only SearchBar modal when both Home and Foods voice buttons are mounted", async () => {
    const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(jest.fn());

    const renderer = mount(
      <EntryTimestampProvider>
        <VoiceMicButton inline />
        <SearchBar onChangeText={jest.fn()} showVoiceButton />
      </EntryTimestampProvider>,
    );

    const voiceButton = renderer.root.findByProps({
      testID: "foods-voice-input-btn",
    });
    expect(voiceButton.props.accessibilityLabel).toBe("voice.microphone");

    await act(async () => {
      await voiceButton.props.onPress();
    });

    expect(mockRequestPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(mockSpeechStart).toHaveBeenCalledTimes(1);
    expect(voiceButton.props.accessibilityLabel).toBe("voice.listening");
    expect(alertSpy).not.toHaveBeenCalled();

    await act(async () => {
      emitSpeechEvent("result", {
        results: [{ transcript: "apple" }],
      });
      emitSpeechEvent("end");
      await flushAsync();
    });

    const modals = renderer.root.findAll(
      (node) =>
        typeof node.type === "string" &&
        node.props.testID === "voice-preview-modal",
    );
    expect(modals).toHaveLength(1);
    expect(modals[0].props.accessibilityLabel).toBe("transcript_preview:apple");

    await act(async () => {
      jest.advanceTimersByTime(1000);
      await flushAsync();
    });

    const reviewModals = renderer.root.findAll(
      (node) =>
        typeof node.type === "string" &&
        node.props.testID === "voice-preview-modal",
    );
    expect(reviewModals).toHaveLength(1);
    expect(reviewModals[0].props.accessibilityLabel).toBe(
      "review_cards:apple",
    );

    alertSpy.mockRestore();
  });

  it("saves voice items to explicit targetMealTime, surfaces VoiceUndoToast with undo, and keeps manual search fallback on screen", async () => {
    const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(jest.fn());
    const { router } = jest.requireMock("expo-router") as { router: { push: jest.Mock } };
    const onVoiceSaved = jest.fn();
    const onVoiceManualSearch = jest.fn();
    const renderer = mountVoiceSearchBar({ onVoiceSaved, onVoiceManualSearch });
    await startAndEmitVoiceTranscript(renderer.root);
    await advanceVoiceTimers();
    expect(latestVoiceModalProps?.targetMealLabel).toBe("Lunch");
    await confirmVoiceSave();
    expectVoiceSaveOutcome(onVoiceSaved, router);
    expectToastAndUndo();
    await triggerVoiceUndo();
    expectUndoneOutcome();
    await triggerManualSearchFallback();
    expectManualSearchOutcome(onVoiceManualSearch, router);
    alertSpy.mockRestore();
  });

  it("routes native speech errors safely and preserves selected timestamp on error and cancel", async () => {
    let timestampApi!: ReturnType<typeof useEntryTimestamp>;

    const renderer = mount(
      <EntryTimestampProvider>
        <TimestampProbe onReady={(api) => (timestampApi = api)} />
        <SearchBar
          onChangeText={jest.fn()}
          showVoiceButton
          targetMealTime={MealTime.Dinner}
        />
      </EntryTimestampProvider>,
    );

    act(() => {
      timestampApi.initializeForDay("2026-12-20");
    });
    expect(timestampApi.getSubmitPayload().day).toBe("2026-12-20");

    const voiceButton = renderer.root.findByProps({
      testID: "foods-voice-input-btn",
    });

    await act(async () => {
      await voiceButton.props.onPress();
    });

    await act(async () => {
      emitSpeechEvent("error", { error: "network" });
      emitSpeechEvent("end");
      await flushAsync();
    });

    expect(latestVoiceModalProps?.flowState).toBe("error_fallback");
    expect(latestVoiceModalProps?.errorKind).toBe("network");
    expect(latestVoiceModalProps?.errorMessage).toBe(
      "voice.networkErrorMessage",
    );
    expect(timestampApi.getSubmitPayload().day).toBe("2026-12-20");

    act(() => {
      (latestVoiceModalProps?.onCancel as (() => void) | undefined)?.();
    });

    expect(latestVoiceModalProps?.flowState).toBe("idle");
    expect(timestampApi.getSubmitPayload().day).toBe("2026-12-20");
  });

  it("routes save failures to save_error without navigating away or resetting timestamp", async () => {
    mockInsertMeal.mockRejectedValueOnce(new Error("disk_full"));
    let timestampApi!: ReturnType<typeof useEntryTimestamp>;

    const renderer = mount(
      <EntryTimestampProvider>
        <TimestampProbe onReady={(api) => (timestampApi = api)} />
        <SearchBar
          onChangeText={jest.fn()}
          showVoiceButton
          targetMealTime={MealTime.Dinner}
          preserveTimestampOnVoiceExit
        />
      </EntryTimestampProvider>,
    );

    act(() => {
      timestampApi.initializeForDay("2026-12-18");
    });

    const voiceButton = renderer.root.findByProps({
      testID: "foods-voice-input-btn",
    });

    await act(async () => {
      await voiceButton.props.onPress();
    });

    await act(async () => {
      emitSpeechEvent("result", { results: [{ transcript: "apple" }] });
      emitSpeechEvent("end");
      await flushAsync();
    });

    await act(async () => {
      jest.advanceTimersByTime(1000);
      await flushAsync();
    });

    await act(async () => {
      await (
        latestVoiceModalProps?.onConfirmSave as
          | (() => Promise<void> | void)
          | undefined
      )?.();
      await flushAsync();
    });

    expect(latestVoiceModalProps?.flowState).toBe("error_fallback");
    expect(latestVoiceModalProps?.errorKind).toBe("save_error");
    expect(latestVoiceModalProps?.errorMessage).toBe("voice.saveError");
    expect(timestampApi.getSubmitPayload().day).toBe("2026-12-18");
  });
});
