import React from "react";
import { FlatList, View } from "react-native";
import TestRenderer, { act } from "react-test-renderer";
import { addDays, startOfDay, subDays } from "date-fns";
import DatePickerSlider from "./index";

const mountedRenderers: TestRenderer.ReactTestRenderer[] = [];

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    i18n: { language: "en" },
  }),
}));

beforeAll(() => {
  jest
    .spyOn(window, "requestAnimationFrame")
    .mockImplementation((callback: FrameRequestCallback) => {
      callback(0);
      return 1;
    });
});

afterEach(() => {
  for (const renderer of mountedRenderers.splice(0)) {
    act(() => {
      renderer.unmount();
    });
  }
});

const getDates = (daysAgo: number) => {
  const today = startOfDay(new Date());
  return {
    today,
    dates: Array.from({ length: daysAgo * 2 + 1 }, (_, index) =>
      addDays(subDays(today, daysAgo), index),
    ),
  };
};

describe("DatePickerSlider", () => {
  it("fits its viewport and leaves selection unchanged during a free swipe", () => {
    const onDateChange = jest.fn();
    let renderer!: TestRenderer.ReactTestRenderer;

    act(() => {
      renderer = TestRenderer.create(
        <DatePickerSlider daysAgo={14} onDateChange={onDateChange} />,
      );
    });
    mountedRenderers.push(renderer);

    const container = renderer.root
      .findAllByType(View)
      .find((view) => typeof view.props.onLayout === "function");
    const flatList = renderer.root.findByType(FlatList);

    expect(container?.props.style).toEqual(
      expect.objectContaining({
        minWidth: 0,
        overflow: "hidden",
        width: "100%",
      }),
    );
    expect(flatList.props.style).toEqual(
      expect.objectContaining({ minWidth: 0, width: "100%" }),
    );
    expect(flatList.props.snapToInterval).toBeUndefined();

    act(() => {
      container?.props.onLayout({ nativeEvent: { layout: { width: 340 } } });
    });

    expect(onDateChange).not.toHaveBeenCalled();
  });

  it("returns to today when the currently selected past date is pressed again", () => {
    const onDateChange = jest.fn();
    const daysAgo = 14;
    let renderer!: TestRenderer.ReactTestRenderer;

    act(() => {
      renderer = TestRenderer.create(
        <DatePickerSlider daysAgo={daysAgo} onDateChange={onDateChange} />,
      );
    });
    mountedRenderers.push(renderer);

    const pastDateIndex = 20;
    const pastDate = getDates(daysAgo).dates[pastDateIndex];
    const flatList = renderer.root.findByType(FlatList);
    const pastDateButton = flatList.props.renderItem({
      item: pastDate,
      index: pastDateIndex,
    });

    act(() => {
      pastDateButton.props.onPress();
    });
    expect(onDateChange).toHaveBeenLastCalledWith(pastDate);

    const updatedFlatList = renderer.root.findByType(FlatList);
    const updatedPastDateButton = updatedFlatList.props.renderItem({
      item: pastDate,
      index: pastDateIndex,
    });
    act(() => {
      updatedPastDateButton.props.onPress();
    });
    expect(onDateChange).toHaveBeenLastCalledWith(getDates(daysAgo).today);
  });

  it("selects a date pressed after measuring the viewport", () => {
    const onDateChange = jest.fn();
    let renderer!: TestRenderer.ReactTestRenderer;

    act(() => {
      renderer = TestRenderer.create(
        <DatePickerSlider daysAgo={30} onDateChange={onDateChange} />,
      );
    });
    mountedRenderers.push(renderer);

    const container = renderer.root
      .findAllByType(View)
      .find((view) => typeof view.props.onLayout === "function");
    act(() => {
      container?.props.onLayout({ nativeEvent: { layout: { width: 296 } } });
    });

    const targetIndex = 33;
    const targetDate = getDates(30).dates[targetIndex];
    const flatList = renderer.root.findByType(FlatList);
    const targetButton = flatList.props.renderItem({
      item: targetDate,
      index: targetIndex,
    });

    act(() => {
      targetButton.props.onPress();
    });

    expect(onDateChange).toHaveBeenCalledWith(getDates(30).dates[targetIndex]);
  });

  it("extends both ends of the date range while the user scrolls", () => {
    let renderer!: TestRenderer.ReactTestRenderer;

    act(() => {
      renderer = TestRenderer.create(<DatePickerSlider daysAgo={30} />);
    });
    mountedRenderers.push(renderer);

    const flatList = renderer.root.findByType(FlatList);
    act(() => {
      flatList.props.onScroll({
        nativeEvent: {
          contentOffset: { x: 0, y: 0 },
          contentSize: { width: 3704, height: 72 },
          layoutMeasurement: { width: 296, height: 72 },
        },
      });
    });

    const extendedFlatList = renderer.root.findByType(FlatList);
    expect(extendedFlatList.props.data).toHaveLength(91);

    act(() => {
      extendedFlatList.props.onScroll({
        nativeEvent: {
          contentOffset: { x: 3400, y: 0 },
          contentSize: { width: 3704, height: 72 },
          layoutMeasurement: { width: 296, height: 72 },
        },
      });
    });

    expect(renderer.root.findByType(FlatList).props.data).toHaveLength(121);
  });
});
