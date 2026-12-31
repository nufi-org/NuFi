import React from "react";
import { Text } from "react-native";
import TestRenderer, { act } from "react-test-renderer";
import BottomBar from "./index";

jest.mock("nativewind", () => ({
  useColorScheme: () => ({ colorScheme: "light" }),
}));

jest.mock("@/src/hooks/usePressFeedback", () => ({
  usePressFeedback: () => ({
    scale: 1,
    onPressIn: jest.fn(),
    onPressOut: jest.fn(),
  }),
}));

jest.mock("@/src/utils/performance/routePrefetch", () => ({
  prefetchRoute: jest.fn(),
  resolveTabHref: (routeName: string) => `/tabs/${routeName}`,
}));

jest.mock("@/src/utils/performance/scheduling", () => ({
  scheduleIdleTask: () => () => {},
}));

jest.mock("@/src/components/CustomizationToolbarHost", () => ({
  CustomizationToolbarSlot: () => null,
  useCustomizationToolbarContext: () => ({ activeToolbar: null }),
}));

type TabBarProps = React.ComponentProps<typeof BottomBar>;

const baseProps = (
  focusedIndex: number,
  navigateToTab: jest.Mock,
  popNestedStackToTop: jest.Mock,
): TabBarProps => ({
  state: {
    index: focusedIndex,
    routes: [
      { key: "r-home", name: "(home)" },
      { key: "r-foods", name: "(foods)" },
      { key: "r-achievements", name: "(achievements)" },
    ],
  },
  descriptors: {
    "r-home": { options: { title: "HomeTab" } },
    "r-foods": { options: { title: "FoodsTab" } },
    "r-achievements": { options: { title: "AchievementsTab" } },
  },
  emitter: { emit: () => ({ defaultPrevented: false }) },
  navigateToTab,
  popNestedStackToTop,
  insets: { bottom: 0 },
});

const pressTab = (renderer: TestRenderer.ReactTestRenderer, label: string) => {
  const textNode = renderer.root
    .findAllByType(Text)
    .find((text) => text.props.children === label);
  if (!textNode) throw new Error(`Tab label not found: ${label}`);
  let target: TestRenderer.ReactTestInstance | null = textNode.parent;
  while (target && typeof target.props.onPress !== "function") {
    target = target.parent;
  }
  if (!target) throw new Error(`Tab button not found: ${label}`);
  act(() => {
    target.props.onPress();
  });
};

const renderBar = (navigateToTab: jest.Mock, popNestedStackToTop: jest.Mock) => {
  let renderer!: TestRenderer.ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(
      <BottomBar {...baseProps(1, navigateToTab, popNestedStackToTop)} />,
    );
  });
  return renderer;
};

describe("BottomBar rapid tab navigation", () => {
  it("routes the latest tap while an earlier navigation is still pending", () => {
    const navigateToTab = jest.fn();
    const popNestedStackToTop = jest.fn();
    const renderer = renderBar(navigateToTab, popNestedStackToTop);

    pressTab(renderer, "AchievementsTab");
    pressTab(renderer, "FoodsTab");

    expect(navigateToTab.mock.calls).toEqual([["r-achievements"], ["r-foods"]]);
    expect(popNestedStackToTop).not.toHaveBeenCalled();
    act(() => renderer.unmount());
  });

  it("pops the nested stack when pressing the already focused tab", () => {
    const navigateToTab = jest.fn();
    const popNestedStackToTop = jest.fn();
    const renderer = renderBar(navigateToTab, popNestedStackToTop);

    pressTab(renderer, "FoodsTab");

    expect(navigateToTab).not.toHaveBeenCalled();
    expect(popNestedStackToTop).toHaveBeenCalledWith("r-foods");
    act(() => renderer.unmount());
  });
});
