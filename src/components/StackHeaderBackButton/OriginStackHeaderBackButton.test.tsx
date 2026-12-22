import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import OriginStackHeaderBackButton from "./OriginStackHeaderBackButton";
import {
  recordVisitedRoute,
  resetRouteHistory,
} from "@/src/utils/navigation/routeOrigin";

const mockNavigate = jest.fn();
const mockReplace = jest.fn();
const mockBack = jest.fn();
const mockGoBack = jest.fn();
const mockDispatch = jest.fn();

let mockSegments: string[] = ["(auth)", "(tabs)", "(profile)", "nutritionSystem"];
let mockSearchParams: Record<string, string | string[] | undefined> = {};
let mockNavCanGoBack = true;
let mockRouterCanGoBack = true;

jest.mock("expo-router", () => ({
  router: {
    navigate: (href: unknown) => mockNavigate(href),
    replace: (href: unknown) => mockReplace(href),
    back: () => mockBack(),
    canGoBack: () => mockRouterCanGoBack,
  },
  useNavigation: () => ({
    canGoBack: () => mockNavCanGoBack,
    goBack: () => mockGoBack(),
    dispatch: (action: unknown) => mockDispatch(action),
  }),
  useSegments: () => mockSegments,
  useGlobalSearchParams: () => mockSearchParams,
}));

jest.mock("nativewind", () => ({
  useColorScheme: () => ({ colorScheme: "light" }),
}));

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: {
      dir: () => "ltr",
    },
  }),
}));

jest.mock("@expo/vector-icons", () => ({
  Ionicons: (props: Record<string, unknown>) => {
    const ReactActual = jest.requireActual("react");
    const { View } = jest.requireActual("react-native");
    return ReactActual.createElement(View, {
      testID: "stack-header-back-icon",
      ...props,
    });
  },
}));

describe("OriginStackHeaderBackButton", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetRouteHistory();
    mockSegments = ["(auth)", "(tabs)", "(profile)", "nutritionSystem"];
    mockSearchParams = {};
    mockNavCanGoBack = true;
    mockRouterCanGoBack = true;
  });

  it("returns to default previous screen via local stack instead of earlier visited screen when not redirected", () => {
    recordVisitedRoute("/(auth)/(tabs)/(home)/aiRecommendation?startDate=2026-12-22");
    recordVisitedRoute("/(auth)/(tabs)/(profile)/nutritionSystem");

    let renderer!: TestRenderer.ReactTestRenderer;
    act(() => {
      renderer = TestRenderer.create(
        <OriginStackHeaderBackButton
          canGoBack
          fallbackRoute="/(auth)/(tabs)/(profile)"
        />,
      );
    });

    const button = renderer.root.findByProps({
      testID: "stack-header-back-button",
    });
    act(() => {
      button.props.onPress();
    });

    expect(mockGoBack).toHaveBeenCalledTimes(1);
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(mockBack).not.toHaveBeenCalled();
  });

  it("falls back to default tab root rather than global session history when local stack is empty and not redirected", () => {
    recordVisitedRoute("/(auth)/(tabs)/(home)/micronutrients?date=2026-12-22");
    mockSegments = ["(auth)", "(tabs)", "(profile)", "handCalibration"];
    mockNavCanGoBack = false;
    mockRouterCanGoBack = true;

    let renderer!: TestRenderer.ReactTestRenderer;
    act(() => {
      renderer = TestRenderer.create(
        <OriginStackHeaderBackButton
          canGoBack={false}
          fallbackRoute="/(auth)/(tabs)/(profile)"
        />,
      );
    });

    const button = renderer.root.findByProps({
      testID: "stack-header-back-button",
    });
    act(() => {
      button.props.onPress();
    });

    expect(mockReplace).toHaveBeenCalledWith("/(auth)/(tabs)/(profile)");
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(mockBack).not.toHaveBeenCalled();
  });

  it("returns directly to the redirecting origin screen when returnTo is set", () => {
    mockSearchParams = {
      returnTo:
        "/(auth)/(tabs)/(home)/aiRecommendation?startDate=2026-12-22&endDate=2026-12-22",
    };

    let renderer!: TestRenderer.ReactTestRenderer;
    act(() => {
      renderer = TestRenderer.create(
        <OriginStackHeaderBackButton
          canGoBack
          fallbackRoute="/(auth)/(tabs)/(profile)"
        />,
      );
    });

    const button = renderer.root.findByProps({
      testID: "stack-header-back-button",
    });
    act(() => {
      button.props.onPress();
    });

    expect(mockDispatch).toHaveBeenCalledWith({ type: "POP_TO_TOP" });
    expect(mockNavigate).toHaveBeenCalledWith(
      "/(auth)/(tabs)/(home)/aiRecommendation?startDate=2026-12-22&endDate=2026-12-22",
    );
    expect(mockReplace).not.toHaveBeenCalled();
  });
});
