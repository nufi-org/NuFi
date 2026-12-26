import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { VesselCustomizeStudio } from "../VesselCustomizeStudio";
import {
  DEFAULT_WATER_VESSELS,
  type WaterVesselPreset,
} from "../waterLoggingLogic";
import { getDefaultVesselShape } from "../waterVesselCustomization";

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, params?: Record<string, unknown>) =>
      params ? `${key}:${JSON.stringify(params)}` : key,
  }),
}));

jest.mock("@expo/vector-icons", () => ({
  Ionicons: () => null,
}));

jest.mock("@/src/utils/scaling", () => ({
  useProportionalScale: () => ({
    responsiveSize: (value: number) => value,
  }),
}));

jest.mock("../WaterVesselGlyph", () => ({
  WaterVesselGlyph: () => null,
}));

const standardVessel = DEFAULT_WATER_VESSELS.find(
  (vessel) => vessel.id === "standard_glass",
)!;

const renderStudio = (sourceVessel: WaterVesselPreset = standardVessel) => {
  const onClose = jest.fn();
  const onCreateCustomVessel = jest.fn();
  const onUpdateCustomVessel = jest.fn();
  const onDeleteCustomVessel = jest.fn();
  const onTogglePinPreferred = jest.fn();
  let tree!: TestRenderer.ReactTestRenderer;

  act(() => {
    tree = TestRenderer.create(
      <VesselCustomizeStudio
        visible
        onClose={onClose}
        sourceVessel={sourceVessel}
        sourceShape={getDefaultVesselShape(
          sourceVessel.baseTemplateId ?? sourceVessel.silhouette,
        )}
        unit="ml"
        unitLabel="ml"
        isDark={false}
        isRTL={false}
        isSourcePinned={false}
        onCreateCustomVessel={onCreateCustomVessel}
        onUpdateCustomVessel={onUpdateCustomVessel}
        onDeleteCustomVessel={onDeleteCustomVessel}
        onTogglePinPreferred={onTogglePinPreferred}
      />,
    );
  });

  return {
    tree,
    onClose,
    onCreateCustomVessel,
    onUpdateCustomVessel,
    onDeleteCustomVessel,
  };
};

describe("VesselCustomizeStudio", () => {
  it("creates a customized vessel and ignores an invalid capacity draft", () => {
    const { tree, onClose, onCreateCustomVessel } = renderStudio();
    const pitcher = DEFAULT_WATER_VESSELS.find(
      (vessel) => vessel.id === "pitcher",
    )!;
    const defaultPitcherShape = getDefaultVesselShape("pitcher");

    act(() => {
      tree.root
        .findByProps({ testID: "add-water-template-switcher-btn" })
        .props.onPress();
    });
    expect(
      tree.root.findByProps({ testID: "add-water-template-picker" }),
    ).toBeDefined();

    act(() => {
      tree.root
        .findByProps({ testID: "add-water-template-pitcher" })
        .props.onPress();
    });
    act(() => {
      tree.root
        .findByProps({ testID: "add-water-custom-name-input" })
        .props.onChangeText("Desk pitcher");
    });
    act(() => {
      tree.root
        .findByProps({ testID: "add-water-capacity-input" })
        .props.onChangeText("not-a-capacity");
    });
    act(() => {
      tree.root
        .findByProps({ testID: "add-water-capacity-apply-btn" })
        .props.onPress();
    });
    act(() => {
      tree.root
        .findByProps({ testID: "add-water-shape-topWidthPct-inc" })
        .props.onPress();
    });
    act(() => {
      tree.root
        .findByProps({ testID: "add-water-studio-save-new-btn" })
        .props.onPress();
    });

    expect(onCreateCustomVessel).toHaveBeenCalledWith(
      expect.objectContaining({
        baseTemplateId: "pitcher",
        name: "Desk pitcher",
        capacityMl: pitcher.defaultCapacityMl,
        shape: expect.objectContaining({
          baseTemplateId: "pitcher",
          topWidthPct: expect.any(Number),
        }),
        persist: true,
        selectAsHero: true,
      }),
    );
    expect(
      onCreateCustomVessel.mock.calls[0][0].shape.topWidthPct,
    ).toBeGreaterThan(defaultPitcherShape.topWidthPct);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("updates and deletes an existing custom vessel through its callbacks", () => {
    const customVessel: WaterVesselPreset = {
      ...standardVessel,
      id: "custom-desk-glass",
      isCustom: true,
      customName: "Desk glass",
      capacityMl: 420,
    };
    const { tree, onUpdateCustomVessel, onDeleteCustomVessel } =
      renderStudio(customVessel);

    act(() => {
      tree.root
        .findByProps({ testID: "add-water-customize-done-btn" })
        .props.onPress();
    });
    expect(onUpdateCustomVessel).toHaveBeenCalledWith(
      "custom-desk-glass",
      expect.objectContaining({
        name: "Desk glass",
        capacityMl: 420,
      }),
    );

    act(() => {
      tree.root
        .findByProps({ testID: "add-water-studio-delete-btn" })
        .props.onPress();
    });
    expect(onDeleteCustomVessel).toHaveBeenCalledWith("custom-desk-glass");
  });
});
