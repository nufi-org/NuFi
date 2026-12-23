import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import ScreenPicker from "@/src/screens/customization/ScreenPicker";
import { useCustomizationStore } from "@/src/store/customizationStore";

const mockRouterPush = jest.fn();

jest.mock("expo-router", () => ({
  router: {
    push: (...args: unknown[]) => mockRouterPush(...args),
  },
  useLocalSearchParams: () => ({}),
}));

jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

jest.mock("@/src/storage", () => ({
  __esModule: true,
  default: {
    getItem: () => undefined,
    setItem: jest.fn(),
    removeItem: jest.fn(),
  },
}));

jest.mock("@/src/utils/addonManager", () => ({
  getInstalledStandaloneWidgets: jest.fn(async () => ({})),
}));

describe("Customize Screens grid selector", () => {
  let renderer: TestRenderer.ReactTestRenderer | null = null;

  beforeEach(() => {
    jest.clearAllMocks();
    useCustomizationStore.setState({ gridResolution: "standard" });
  });

  afterEach(async () => {
    if (!renderer) return;
    const mounted = renderer;
    renderer = null;
    await act(async () => mounted.unmount());
  });

  it("exposes accessible standard and high-precision choices and persists the selection", async () => {
    await act(async () => {
      renderer = TestRenderer.create(<ScreenPicker />);
    });

    const standardOption = renderer!.root.findByProps({
      testID: "customization-grid-resolution-standard",
    });
    const highPrecisionOption = renderer!.root.findByProps({
      testID: "customization-grid-resolution-highPrecision",
    });
    expect(standardOption.props.accessibilityRole).toBe("radio");
    expect(standardOption.props.accessibilityState.selected).toBe(true);

    await act(async () => highPrecisionOption.props.onPress());
    expect(useCustomizationStore.getState().gridResolution).toBe(
      "highPrecision",
    );
    expect(
      renderer!.root.findByProps({
        testID: "customization-grid-resolution-highPrecision",
      }).props.accessibilityState.selected,
    ).toBe(true);
  });
});
