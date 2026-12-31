import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import OriginStackHeaderBackButton from "./OriginStackHeaderBackButton";
import {
  recordVisitedRoute,
  resetRouteHistory,
} from "@/src/utils/navigation/routeOrigin";
import {
  registerJumpIntent,
  resetJumpIntentState,
} from "@/src/utils/navigation/jumpIntent";

const mockNavigate = jest.fn();
const mockReplace = jest.fn();
const mockBack = jest.fn();
const mockGoBack = jest.fn();
const mockDispatch = jest.fn();
const mockSetParams = jest.fn();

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
    setParams: (params: unknown) => mockSetParams(params),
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

function renderAndPressBackButton(canGoBack = true) {
  let renderer!: TestRenderer.ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(
      <OriginStackHeaderBackButton
        canGoBack={canGoBack}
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
  return renderer;
}

describe("OriginStackHeaderBackButton", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetRouteHistory();
    resetJumpIntentState();
    mockSegments = ["(auth)", "(tabs)", "(profile)", "nutritionSystem"];
    mockSearchParams = {};
    mockNavCanGoBack = true;
    mockRouterCanGoBack = true;
  });

  it("returns to the natural parent route when not redirected, never session history", () => {
    recordVisitedRoute("/(auth)/(tabs)/(home)/aiRecommendation?startDate=2026-12-22");
    recordVisitedRoute("/(auth)/(tabs)/(profile)/nutritionSystem");

    renderAndPressBackButton();

    expect(mockReplace).toHaveBeenCalledWith("/(auth)/(tabs)/(profile)");
    expect(mockGoBack).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(mockBack).not.toHaveBeenCalled();
  });

  it("returns to the natural parent route when local stack is empty and not redirected", () => {
    recordVisitedRoute("/(auth)/(tabs)/(home)/micronutrients?date=2026-12-22");
    mockSegments = ["(auth)", "(tabs)", "(profile)", "handCalibration"];
    mockNavCanGoBack = false;
    mockRouterCanGoBack = true;

    renderAndPressBackButton(false);

    expect(mockReplace).toHaveBeenCalledWith("/(auth)/(tabs)/(profile)");
    expect(mockBack).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it("uses real router history back only when no parent fallback exists", () => {
    mockSegments = ["(auth)", "(tabs)", "(profile)", "handCalibration"];
    mockNavCanGoBack = false;
    mockRouterCanGoBack = true;

    let renderer!: TestRenderer.ReactTestRenderer;
    act(() => {
      renderer = TestRenderer.create(
        <OriginStackHeaderBackButton
          canGoBack={false}
          fallbackRoute=""
        />,
      );
    });
    const button = renderer.root.findByProps({
      testID: "stack-header-back-button",
    });
    act(() => {
      button.props.onPress();
    });

    expect(mockBack).toHaveBeenCalledTimes(1);
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("falls back to the natural parent route only when no history exists at all", () => {
    mockSegments = ["(auth)", "(tabs)", "(profile)", "handCalibration"];
    mockNavCanGoBack = false;
    mockRouterCanGoBack = false;

    renderAndPressBackButton(false);

    expect(mockReplace).toHaveBeenCalledWith("/(auth)/(tabs)/(profile)");
    expect(mockBack).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it("returns to the redirecting origin screen when an active jump intent backs the returnTo param", () => {
    const origin =
      "/(auth)/(tabs)/(home)/aiRecommendation?startDate=2026-12-22&endDate=2026-12-22";
    mockSearchParams = { returnTo: origin };
    registerJumpIntent(origin, "/(auth)/(tabs)/(profile)/nutritionSystem");

    renderAndPressBackButton();

    expect(mockDispatch).toHaveBeenCalledWith({ type: "POP_TO_TOP" });
    expect(mockNavigate).toHaveBeenCalledWith(origin);
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("ignores a lingering returnTo param when no active jump intent exists (manual entry flow)", () => {
    mockSearchParams = {
      returnTo:
        "/(auth)/(tabs)/(home)/aiRecommendation?startDate=2026-12-22&endDate=2026-12-22",
    };

    renderAndPressBackButton();

    expect(mockReplace).toHaveBeenCalledWith("/(auth)/(tabs)/(profile)");
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(mockBack).not.toHaveBeenCalled();
    expect(mockGoBack).not.toHaveBeenCalled();
  });

  it("consumes the jump intent on first back press so a second press settles on the natural parent", () => {
    const origin =
      "/(auth)/(tabs)/(home)/aiRecommendation?startDate=2026-12-22&endDate=2026-12-22";
    mockSearchParams = { returnTo: origin };
    registerJumpIntent(origin, "/(auth)/(tabs)/(profile)/nutritionSystem");

    renderAndPressBackButton();
    renderAndPressBackButton();

    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockReplace).toHaveBeenCalledWith("/(auth)/(tabs)/(profile)");
    expect(mockGoBack).not.toHaveBeenCalled();
  });
});
