import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { DirectionalSwitch } from "../components/formControls/DirectionalSwitch.web";

let mockDir: "ltr" | "rtl" = "ltr";

jest.mock("nativewind", () => ({
  useColorScheme: () => ({ colorScheme: "light" }),
}));

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: mockDir === "rtl" ? "ar" : "en", dir: () => mockDir },
  }),
}));

function findThumb(renderer: TestRenderer.ReactTestRenderer) {
  return renderer.root.find(
    (node) =>
      node.props?.pointerEvents === "none" &&
      node.props?.style?.position === "absolute",
  );
}

describe("DirectionalSwitch web interaction", () => {
  it("toggles accessibility state and places the thumb on the correct side in both directions", () => {
    const onValueChange = jest.fn();
    let renderer!: TestRenderer.ReactTestRenderer;
    act(() => {
      renderer = TestRenderer.create(
        <DirectionalSwitch
          accessibilityLabel="Confirm"
          value={false}
          onValueChange={onValueChange}
        />,
      );
    });

    const control = () =>
      renderer.root.find(
        (node) =>
          node.props?.accessibilityLabel === "Confirm" &&
          node.props?.accessibilityRole === "switch" &&
          typeof node.props?.onPress === "function",
      );
    expect(control().props.accessibilityRole).toBe("switch");
    expect(control().props.accessibilityState).toEqual({ checked: false });
    expect(findThumb(renderer).props.style.left).toBe(0);

    act(() => control().props.onPress());
    expect(onValueChange).toHaveBeenCalledWith(true);

    mockDir = "rtl";
    act(() => {
      renderer.update(
        <DirectionalSwitch
          accessibilityLabel="Confirm"
          value={false}
          onValueChange={onValueChange}
        />,
      );
    });
    expect(findThumb(renderer).props.style.left).toBe(20);

    act(() => {
      renderer.update(
        <DirectionalSwitch
          accessibilityLabel="Confirm"
          value={true}
          onValueChange={onValueChange}
        />,
      );
    });
    expect(control().props.accessibilityState).toEqual({ checked: true });
    expect(findThumb(renderer).props.style.left).toBe(0);

    mockDir = "ltr";
    act(() => {
      renderer.update(
        <DirectionalSwitch
          accessibilityLabel="Confirm"
          value={true}
          onValueChange={onValueChange}
        />,
      );
    });
    expect(findThumb(renderer).props.style.left).toBe(20);
    act(() => renderer.unmount());
  });
});
