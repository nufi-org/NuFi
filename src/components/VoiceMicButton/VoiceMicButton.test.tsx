import React from "react";
import { Alert, Text } from "react-native";
import TestRenderer, { act } from "react-test-renderer";
import { VoiceMicButton } from "./index";
import { EntryTimestampProvider } from "@/src/context/EntryTimestampContext";

const speechListeners: Record<string, ((event?: unknown) => void) | undefined> =
  {};
let mockDir: "ltr" | "rtl" = "ltr";

const mockRequestPermissionsAsync = jest.fn(async () => ({ granted: true }));
const mockSpeechStart = jest.fn();
const mockSpeechStop = jest.fn();
const mockGetInstalledEmbeddedData = jest.fn(async (_category: string) => ({}));
const mockInsertMeal = jest.fn(async (_meal: unknown) => ({
  status: true,
  payload: { id: "meal-voice-1" },
}));
const mockDeleteMealById = jest.fn(async (_id: string) => ({ status: true }));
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

jest.mock("@expo/vector-icons", () => ({
  Ionicons: () => null,
}));

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: {
      language: mockDir === "rtl" ? "ar" : "en",
      dir: () => mockDir,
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
  searchAllFoods: jest.fn(async () => ({ data: [] })),
}));

jest.mock("@/src/query/QueryProvider", () => ({
  _queryClient: {
    invalidateQueries: jest.fn(async () => undefined),
  },
}));

const mockSyncUsageSignals = jest.fn();
jest.mock("@/src/store/nutritionSystemStore", () => ({
  useNutritionSystemStore: {
    getState: () => ({
      syncUsageSignals: (...args: unknown[]) => mockSyncUsageSignals(...args),
    }),
  },
}));

jest.mock("@/src/components/VoicePreviewModal", () => ({
  VoicePreviewModal: ({
    visible,
    flowState,
    spokenText,
    items,
    onSkipPreview,
    onUpdateQuantity,
    onConfirmSave,
    onManualSearch,
    onRetry,
  }: {
    visible: boolean;
    flowState: string;
    spokenText: string;
    items: { matched_meal_id: string | null; quantity: number }[];
    onSkipPreview: (openEditor?: boolean) => void;
    onUpdateQuantity: (index: number, qty: number) => void;
    onConfirmSave: () => void;
    onManualSearch: () => void;
    onRetry: () => void;
  }) => {
    const ReactActual = jest.requireActual("react");
    const { View } = jest.requireActual("react-native");
    return visible
      ? ReactActual.createElement(View, {
          testID: "voice-preview-modal",
          accessibilityLabel: `${flowState}:${spokenText}`,
          items,
          onSkipPreview,
          onUpdateQuantity,
          onConfirmSave,
          onManualSearch,
          onRetry,
        })
      : null;
  },
}));

jest.mock("@/src/components/VoicePreviewModal/VoiceUndoToast", () => ({
  VoiceUndoToast: ({
    undoState,
    onUndo,
  }: {
    undoState: { mealId: string; status: string } | null;
    onUndo: () => void;
  }) => {
    const ReactActual = jest.requireActual("react");
    const { View } = jest.requireActual("react-native");
    return undoState
      ? ReactActual.createElement(View, {
          testID: "voice-undo-toast",
          accessibilityLabel: `${undoState.status}:${undoState.mealId}`,
          onUndo,
        })
      : null;
  },
}));

jest.mock("@/src/utils/scaling", () => ({
  useProportionalScale: () => ({
    responsiveSize: (value: number) => value,
  }),
}));

const flushAsync = async () => {
  await Promise.resolve();
  await Promise.resolve();
};

const mountedRenderers: TestRenderer.ReactTestRenderer[] = [];

const mount = (element: React.ReactElement) => {
  let renderer!: TestRenderer.ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(element);
  });
  mountedRenderers.push(renderer);
  return renderer;
};

describe("VoiceMicButton state machine", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    mockDir = "ltr";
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

  it("renders only the circular microphone button without mode labels above it", () => {
    const renderer = mount(
      <EntryTimestampProvider>
        <VoiceMicButton inline />
      </EntryTimestampProvider>,
    );

    const container = renderer.root.findByProps({
      testID: "voice-mic-container",
    });
    expect(container.props.className).toBe("self-start rounded-full");
    expect(container.props.style).toEqual({ alignSelf: "flex-start" });

    const micButton = renderer.root.findByProps({
      testID: "voice-mic-button",
    });
    expect(micButton.props.style).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          width: 65,
          height: 65,
          borderRadius: 32.5,
        }),
      ]),
    );

    const renderedTexts = renderer.root.findAllByType(Text);
    expect(renderedTexts).toHaveLength(0);
  });

  it("mirrors floating container side between LTR and RTL", () => {
    const renderer = mount(
      <EntryTimestampProvider>
        <VoiceMicButton />
      </EntryTimestampProvider>,
    );

    const ltrContainer = renderer.root.findByProps({
      testID: "voice-mic-container",
    });
    expect(ltrContainer.props.style).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          right: 20,
          alignItems: "flex-end",
        }),
      ]),
    );

    mockDir = "rtl";
    act(() => {
      renderer.update(
        <EntryTimestampProvider>
          <VoiceMicButton />
        </EntryTimestampProvider>,
      );
    });

    const rtlContainer = renderer.root.findByProps({
      testID: "voice-mic-container",
    });
    expect(rtlContainer.props.style).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          left: 20,
          alignItems: "flex-start",
        }),
      ]),
    );
  });

  it("transitions idle -> listening -> transcript_preview (1000ms) -> review_cards -> save -> undo", async () => {
    const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(jest.fn());

    const renderer = mount(
      <EntryTimestampProvider>
        <VoiceMicButton inline />
      </EntryTimestampProvider>,
    );

    const micButton = renderer.root.findByProps({
      testID: "voice-mic-button",
    });

    await act(async () => {
      await micButton.props.onPress();
    });

    expect(mockRequestPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(mockSpeechStart).toHaveBeenCalledTimes(1);
    expect(alertSpy).not.toHaveBeenCalled();

    await act(async () => {
      speechListeners.result?.({
        results: [{ transcript: "2 apple and banana" }],
      });
      speechListeners.end?.();
      await flushAsync();
    });

    // Shows transcript_preview first
    const previewModal = renderer.root.find(
      (node) =>
        typeof node.type === "string" &&
        node.props.testID === "voice-preview-modal",
    );
    expect(previewModal.props.accessibilityLabel).toBe(
      "transcript_preview:2 apple and banana",
    );

    // Advances to review_cards after 1000ms
    await act(async () => {
      jest.advanceTimersByTime(1000);
      await flushAsync();
    });

    const reviewModal = renderer.root.find(
      (node) =>
        typeof node.type === "string" &&
        node.props.testID === "voice-preview-modal",
    );
    expect(reviewModal.props.accessibilityLabel).toBe(
      "review_cards:2 apple and banana",
    );
    expect(reviewModal.props.items).toHaveLength(2);

    // Update first item quantity via quick chip handler
    act(() => {
      reviewModal.props.onUpdateQuantity(0, 3);
    });

    // Save meal
    await act(async () => {
      reviewModal.props.onConfirmSave();
      await flushAsync();
    });

    expect(mockInsertMeal).toHaveBeenCalledTimes(1);
    expect(mockInsertMeal).toHaveBeenCalledWith(
      expect.objectContaining({
        consumedAt: expect.any(String),
        timezone: expect.any(String),
        utcOffsetMinutes: expect.any(Number),
      }),
    );
    const toast = renderer.root.find(
      (node) =>
        typeof node.type === "string" &&
        node.props.testID === "voice-undo-toast",
    );
    expect(toast.props.accessibilityLabel).toBe("saved:meal-voice-1");

    // Undo deletes the saved meal
    await act(async () => {
      toast.props.onUndo();
      await flushAsync();
    });

    expect(mockDeleteMealById).toHaveBeenCalledWith("meal-voice-1");
    alertSpy.mockRestore();
  });

  it("transitions to error_fallback when no catalog item matches and supports manual search", async () => {
    const renderer = mount(
      <EntryTimestampProvider>
        <VoiceMicButton inline />
      </EntryTimestampProvider>,
    );

    const micButton = renderer.root.findByProps({
      testID: "voice-mic-button",
    });

    await act(async () => {
      await micButton.props.onPress();
    });

    await act(async () => {
      speechListeners.result?.({
        results: [{ transcript: "زلابيا غريبة" }],
      });
      speechListeners.end?.();
      await flushAsync();
    });

    await act(async () => {
      jest.advanceTimersByTime(1000);
      await flushAsync();
    });

    const errorModal = renderer.root.find(
      (node) =>
        typeof node.type === "string" &&
        node.props.testID === "voice-preview-modal",
    );
    expect(errorModal.props.accessibilityLabel).toBe(
      "error_fallback:زلابيا غريبة",
    );

    act(() => {
      errorModal.props.onManualSearch();
    });
    expect(mockRouterPush).toHaveBeenCalledWith("/(auth)/(tabs)/(foods)");
  });
});
