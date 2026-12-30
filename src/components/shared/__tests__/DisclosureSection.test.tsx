import React from "react";
import { Text } from "react-native";
import TestRenderer, { act } from "react-test-renderer";
import { DisclosureSection } from "../DisclosureSection";

jest.mock("@expo/vector-icons/Ionicons", () => {
  const mockReact = jest.requireActual<typeof import("react")>("react");
  return (props: Record<string, unknown>) =>
    mockReact.createElement("Ionicons", props);
});

jest.mock("@expo/vector-icons", () => ({
  Ionicons: "Ionicons",
}));

const detailText = "internal detail";

describe("DisclosureSection", () => {
  it("keeps secondary content collapsed by default and toggles it", () => {
    let renderer!: TestRenderer.ReactTestRenderer;
    act(() => {
      renderer = TestRenderer.create(
        <DisclosureSection title="Details / Diagnostics" testID="details">
          <Text testID="secret-detail">{detailText}</Text>
        </DisclosureSection>,
      );
    });
    expect(JSON.stringify(renderer.toJSON())).not.toContain("internal detail");
    const toggle = renderer.root.findByProps({ testID: "details-toggle" });
    expect(toggle.props.accessibilityState).toEqual({ expanded: false });
    act(() => {
      toggle.props.onPress();
    });
    expect(JSON.stringify(renderer.toJSON())).toContain("internal detail");
    expect(
      renderer.root.findByProps({ testID: "details-toggle" }).props
        .accessibilityState,
    ).toEqual({ expanded: true });
    act(() => {
      renderer.root.findByProps({ testID: "details-toggle" }).props.onPress();
    });
    expect(JSON.stringify(renderer.toJSON())).not.toContain("internal detail");
  });
});
