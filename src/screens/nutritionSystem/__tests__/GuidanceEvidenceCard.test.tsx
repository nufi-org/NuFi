import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import GuidanceEvidenceCard from "../components/GuidanceEvidenceCard";

jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

jest.mock("@expo/vector-icons/Ionicons", () => {
  const mockReact = jest.requireActual<typeof import("react")>("react");
  return (props: Record<string, unknown>) =>
    mockReact.createElement("Ionicons", props);
});

jest.mock("@expo/vector-icons", () => ({
  Ionicons: "Ionicons",
}));

describe("GuidanceEvidenceCard", () => {
  it("keeps evidence and caveats collapsed until requested", () => {
    let renderer!: TestRenderer.ReactTestRenderer;
    act(() => {
      renderer = TestRenderer.create(<GuidanceEvidenceCard />);
    });

    const serializedClosed = JSON.stringify(renderer.toJSON());
    expect(serializedClosed).toContain(
      "nutritionSystem.guidanceLayer.title",
    );
    expect(serializedClosed).not.toContain(
      "nutritionSystem.guidanceLayer.sodiumBody",
    );

    const toggle = renderer.root.findByProps({
      testID: "nutrition-guidance-disclosure-toggle",
    });
    expect(toggle.props.accessibilityState).toEqual({ expanded: false });
    expect(toggle.props.className).toContain("min-h-[44px]");

    act(() => {
      toggle.props.onPress();
    });

    const serializedOpen = JSON.stringify(renderer.toJSON());
    expect(serializedOpen).toContain(
      "nutritionSystem.guidanceLayer.sodiumBody",
    );
    expect(serializedOpen).toContain(
      "nutritionSystem.guidanceLayer.sugarBody",
    );
    expect(serializedOpen).toContain(
      "nutritionSystem.guidanceLayer.sourcesLabel",
    );
  });
});
