import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import StackHeaderBackButton from "./index";

let mockDir: "ltr" | "rtl" = "ltr";
const mockRouterBack = jest.fn();
let mockCanGoBack = true;

jest.mock("expo-router", () => ({
  router: {
    back: () => mockRouterBack(),
    canGoBack: () => mockCanGoBack,
  },
}));

jest.mock("nativewind", () => ({
  useColorScheme: () => ({ colorScheme: "light" }),
}));

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: {
      dir: () => mockDir,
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

describe("StackHeaderBackButton", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockDir = "ltr";
  });

  it("renders arrow-back in LTR and arrow-forward in RTL", () => {
    let renderer!: TestRenderer.ReactTestRenderer;
    act(() => {
      renderer = TestRenderer.create(<StackHeaderBackButton canGoBack />);
    });

    expect(
      renderer.root.findByProps({ testID: "stack-header-back-icon" }).props.name,
    ).toBe("arrow-back");

    mockDir = "rtl";
    act(() => {
      renderer.update(<StackHeaderBackButton canGoBack />);
    });

    expect(
      renderer.root.findByProps({ testID: "stack-header-back-icon" }).props.name,
    ).toBe("arrow-forward");
  });

  it("returns null when canGoBack is false and invokes router.back by default", () => {
    let renderer!: TestRenderer.ReactTestRenderer;
    act(() => {
      renderer = TestRenderer.create(<StackHeaderBackButton canGoBack={false} />);
    });

    expect(renderer.toJSON()).toBeNull();

    act(() => {
      renderer.update(<StackHeaderBackButton canGoBack />);
    });

    const button = renderer.root.findByProps({
      testID: "stack-header-back-button",
    });
    act(() => {
      button.props.onPress();
    });
    expect(mockRouterBack).toHaveBeenCalledTimes(1);
  });

  it("prioritizes router.back to return to previous screen and falls back to onPress when cannot go back", () => {
    const customOnPress = jest.fn();
    mockCanGoBack = true;
    let renderer!: TestRenderer.ReactTestRenderer;
    act(() => {
      renderer = TestRenderer.create(
        <StackHeaderBackButton canGoBack onPress={customOnPress} />,
      );
    });

    const button = renderer.root.findByProps({
      testID: "stack-header-back-button",
    });
    act(() => {
      button.props.onPress();
    });
    expect(mockRouterBack).toHaveBeenCalledTimes(1);
    expect(customOnPress).not.toHaveBeenCalled();

    mockCanGoBack = false;
    act(() => {
      button.props.onPress();
    });
    expect(customOnPress).toHaveBeenCalledTimes(1);
  });

  it("prefers custom onPress over router.back when preferCustomOnPress is true", () => {
    const customOnPress = jest.fn();
    mockCanGoBack = true;
    let renderer!: TestRenderer.ReactTestRenderer;
    act(() => {
      renderer = TestRenderer.create(
        <StackHeaderBackButton
          canGoBack
          preferCustomOnPress
          onPress={customOnPress}
        />,
      );
    });

    const button = renderer.root.findByProps({
      testID: "stack-header-back-button",
    });
    act(() => {
      button.props.onPress();
    });
    expect(customOnPress).toHaveBeenCalledTimes(1);
    expect(mockRouterBack).not.toHaveBeenCalled();
  });
});
