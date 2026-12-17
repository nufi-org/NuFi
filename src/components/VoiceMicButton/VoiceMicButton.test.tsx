import React from "react";
import { Alert, Text } from "react-native";
import TestRenderer, { act } from "react-test-renderer";
import { VoiceMicButton } from "./index";

const speechListeners: Record<string, ((event?: unknown) => void) | undefined> =
  {};
let mockDir: "ltr" | "rtl" = "ltr";

const mockRequestPermissionsAsync = jest.fn(async () => ({ granted: true }));
const mockSpeechStart = jest.fn();
const mockSpeechStop = jest.fn();
const mockGetInstalledEmbeddedData = jest.fn(async (_category: string) => ({}));
const mockInsertMeal = jest.fn(async (_meal: unknown) => undefined);
const mockFindFoodFromVoiceText = jest.fn(
  (_text: string, _foods: unknown) => ({
    id: "apple",
    name: "Apple",
    calories: 95,
    protein: 0.5,
    carbs: 25,
    fat: 0.3,
  }),
);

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

jest.mock("@/src/utils/voiceMatcher", () => ({
  findFoodFromVoiceText: (text: string, foods: unknown) =>
    mockFindFoodFromVoiceText(text, foods),
}));

jest.mock("@/src/utils/services", () => ({
  insertMeal: (meal: unknown) => mockInsertMeal(meal),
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
    spokenText,
  }: {
    visible: boolean;
    spokenText: string;
  }) => {
    const ReactActual = jest.requireActual("react");
    const { View } = jest.requireActual("react-native");
    return visible
      ? ReactActual.createElement(View, {
          testID: "voice-preview-modal",
          accessibilityLabel: spokenText,
        })
      : null;
  },
}));

jest.mock("@/src/utils/scaling", () => ({
  useProportionalScale: () => ({
    responsiveSize: (value: number) => value,
  }),
}));

describe("VoiceMicButton", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockDir = "ltr";
    Object.keys(speechListeners).forEach((key) => {
      delete speechListeners[key];
    });
  });

  it("renders only the circular microphone button without mode labels above it", () => {
    let renderer!: TestRenderer.ReactTestRenderer;
    act(() => {
      renderer = TestRenderer.create(<VoiceMicButton inline />);
    });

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
    let renderer!: TestRenderer.ReactTestRenderer;
    act(() => {
      renderer = TestRenderer.create(<VoiceMicButton />);
    });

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
      renderer.update(<VoiceMicButton />);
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

  it("uses local speech matching directly without any Cloud AI checks or prompts", async () => {
    const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(jest.fn());

    let renderer!: TestRenderer.ReactTestRenderer;
    act(() => {
      renderer = TestRenderer.create(<VoiceMicButton inline />);
    });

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
        results: [{ transcript: "apple" }],
      });
      await speechListeners.end?.();
    });

    expect(mockGetInstalledEmbeddedData).toHaveBeenCalledWith("nutrition");
    expect(mockFindFoodFromVoiceText).toHaveBeenCalledWith(
      "apple",
      expect.any(Array),
    );
    expect(
      renderer.root.findByProps({ testID: "voice-preview-modal" }),
    ).toBeTruthy();

    alertSpy.mockRestore();
  });
});
