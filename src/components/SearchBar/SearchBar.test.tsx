import React from "react";
import { Alert } from "react-native";
import TestRenderer, { act } from "react-test-renderer";
import SearchBar from "./index";
import { VoiceMicButton } from "@/src/components/VoiceMicButton";
import { EntryTimestampProvider } from "@/src/context/EntryTimestampContext";

const speechListeners: Record<string, ((event?: unknown) => void)[]> = {};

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

jest.mock("@/src/components/VoicePreviewModal", () => ({
  VoicePreviewModal: ({
    visible,
    flowState,
    spokenText,
  }: {
    visible: boolean;
    flowState: string;
    spokenText: string;
  }) => {
    const ReactActual = jest.requireActual("react");
    const { View } = jest.requireActual("react-native");
    return visible
      ? ReactActual.createElement(View, {
          testID: "voice-preview-modal",
          accessibilityLabel: `${flowState}:${spokenText}`,
        })
      : null;
  },
}));

jest.mock("@/src/components/VoicePreviewModal/VoiceUndoToast", () => ({
  VoiceUndoToast: () => null,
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

describe("SearchBar voice input button", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    Object.keys(speechListeners).forEach((key) => {
      delete speechListeners[key];
    });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("hides the voice button when showVoiceButton is omitted", () => {
    let renderer!: TestRenderer.ReactTestRenderer;
    act(() => {
      renderer = TestRenderer.create(
        <EntryTimestampProvider>
          <SearchBar onChangeText={jest.fn()} />
        </EntryTimestampProvider>,
      );
    });

    const matches = renderer.root.findAllByProps({
      testID: "foods-voice-input-btn",
    });
    expect(matches).toHaveLength(0);
  });

  it("shares voice state machine and opens only SearchBar modal when both Home and Foods voice buttons are mounted", async () => {
    const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(jest.fn());

    let renderer!: TestRenderer.ReactTestRenderer;
    act(() => {
      renderer = TestRenderer.create(
        <EntryTimestampProvider>
          <VoiceMicButton inline />
          <SearchBar onChangeText={jest.fn()} showVoiceButton />
        </EntryTimestampProvider>,
      );
    });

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
      await Promise.resolve();
      await Promise.resolve();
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
      await Promise.resolve();
      await Promise.resolve();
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
});
