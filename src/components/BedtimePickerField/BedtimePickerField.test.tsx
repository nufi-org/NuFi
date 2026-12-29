import React from "react";
import { StyleSheet, TextInput } from "react-native";
import TestRenderer, { act } from "react-test-renderer";
import BedtimePickerField from "./index";

jest.mock("nativewind", () => ({
  useColorScheme: () => ({ colorScheme: "light" }),
}));

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, vars?: Record<string, string>) =>
      vars ? `${key}:${JSON.stringify(vars)}` : key,
  }),
}));

jest.mock("@/src/utils/scaling", () => ({
  useProportionalScale: () => ({
    responsiveSize: (base: number) => base,
  }),
}));

jest.mock("@expo/vector-icons", () => ({
  Ionicons: (props: Record<string, unknown>) => {
    const ReactActual = jest.requireActual("react");
    const { View } = jest.requireActual("react-native");
    return ReactActual.createElement(View, {
      testID: "bedtime-icon",
      ...props,
    });
  },
}));

describe("BedtimePickerField", () => {
  it("constrains the TextInput and stepper buttons so +30m cannot overflow narrow phone screens", () => {
    const onChangeBedtime = jest.fn();

    let renderer!: TestRenderer.ReactTestRenderer;
    act(() => {
      renderer = TestRenderer.create(
        <BedtimePickerField
          testIDPrefix="schedule-bedtime"
          title="Usual Bedtime"
          value="23:00"
          hasCustomValue
          sourceBadgeText="Custom (23:00)"
          onChangeBedtime={onChangeBedtime}
        />,
      );
    });

    const card = renderer.root.findByProps({ testID: "schedule-bedtime-card" });
    expect(String(card.props.className)).toContain("w-full");
    expect(String(card.props.className)).toContain("overflow-hidden");

    const input = renderer.root.findByType(TextInput);
    const flatInputStyle = StyleSheet.flatten(input.props.style);
    expect(flatInputStyle?.minWidth).toBe(0);
    expect(flatInputStyle?.flexShrink).toBe(1);
    expect(String(input.props.className)).toContain("min-w-0");
    expect(String(input.props.className)).toContain("flex-1");

    const findStepButton = (testID: string) =>
      renderer.root
        .findAllByProps({ testID })
        .find((node) => typeof node.props.className === "string")!;
    const minusBtn = findStepButton("schedule-bedtime-minus-30");
    const plusBtn = findStepButton("schedule-bedtime-plus-30");
    expect(String(minusBtn.props.className)).toContain("shrink-0");
    expect(String(plusBtn.props.className)).toContain("shrink-0");

    act(() => {
      plusBtn.props.onPress();
    });
    expect(onChangeBedtime).toHaveBeenCalledWith("23:30");

    act(() => {
      minusBtn.props.onPress();
    });
    expect(onChangeBedtime).toHaveBeenCalledWith("22:30");
  });
});
