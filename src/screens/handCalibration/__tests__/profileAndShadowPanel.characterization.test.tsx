import React from "react";
import TestRenderer, { act, type ReactTestRenderer } from "react-test-renderer";
import { createDefaultHandCalibrationSession } from "@/src/utils/handCalibration";
import { ProfileAndShadowPanel } from "../ProfileAndShadowPanel";
import {
  deriveProfileShadowStyle,
  sanitizeBiasAdjustment,
} from "../profileAndShadowModel";

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, params?: Record<string, unknown>) =>
      params ? `${key}:${JSON.stringify(params)}` : key,
    i18n: { dir: () => "ltr" },
  }),
}));

jest.mock("nativewind", () => ({
  useColorScheme: () => ({ colorScheme: "light" }),
}));

jest.mock("@expo/vector-icons", () => {
  const mockReact = jest.requireActual<typeof import("react")>("react");
  return {
    Ionicons: (props: Record<string, unknown>) =>
      mockReact.createElement("Ionicons", props),
  };
});

const findButtonByText = (tree: ReactTestRenderer, labelPrefix: string) =>
  tree.root.find(
    (n) =>
      n.props.accessibilityRole === "button" &&
      n.findAll(
        (c) =>
          typeof c.props.children === "string" &&
          c.props.children.startsWith(labelPrefix),
      ).length > 0,
  );

const pressButton = (tree: ReactTestRenderer, labelPrefix: string) => {
  act(() => {
    findButtonByText(tree, labelPrefix).props.onPress();
  });
};

const getInputs = (tree: ReactTestRenderer) =>
  tree.root.findAllByType(
    "TextInput" as unknown as React.ComponentType<Record<string, unknown>>,
  );

function setupPanel() {
  const baseline = createDefaultHandCalibrationSession({
    calibrationId: "cal-prof-1",
    profileLabel: "Athlete",
    nowIso: "2026-12-20T00:00:00.000Z",
  });
  const session = { ...baseline, state: "needs_recheck" as const };
  const handlers = {
    onUpdateLabel: jest.fn(),
    onChangeDominantHand: jest.fn(),
    onToggleSecondaryHand: jest.fn(),
    onToggleManualLock: jest.fn(),
    onAdjustBiasFactor: jest.fn(),
    onResetProfile: jest.fn(),
    onImportProfile: jest.fn(),
    onDeleteProfile: jest.fn(),
  };
  let tree!: ReactTestRenderer;
  act(() => {
    tree = TestRenderer.create(
      <ProfileAndShadowPanel
        session={session}
        baselineSession={baseline}
        storageTier="mmkv"
        {...handlers}
      />,
    );
  });
  return { tree, handlers };
}

function cleanupPanel(tree: ReactTestRenderer) {
  act(() => {
    tree.unmount();
  });
}

describe("ProfileAndShadowPanel characterization", () => {
  it("validates profile labels and confirms dominant hand switches", () => {
    const { tree, handlers } = setupPanel();
    const inputs = getInputs(tree);
    act(() => {
      inputs[0].props.onChangeText("user@example.com");
    });
    pressButton(tree, "handCalibration.profile.applyLabel");
    expect(handlers.onUpdateLabel).not.toHaveBeenCalled();

    act(() => {
      inputs[0].props.onChangeText("Runner Profile");
    });
    pressButton(tree, "handCalibration.profile.applyLabel");
    expect(handlers.onUpdateLabel).toHaveBeenCalledWith("Runner Profile");

    pressButton(tree, "handCalibration.profile.handLeft");
    expect(handlers.onChangeDominantHand).not.toHaveBeenCalled();
    pressButton(tree, "handCalibration.profile.confirmDominantChange");
    expect(handlers.onChangeDominantHand).toHaveBeenCalledWith("left");
    cleanupPanel(tree);
  });

  it("adjusts bias, toggles manual locks, and double-confirms profile reset", () => {
    const { tree, handlers } = setupPanel();
    act(() => {
      findButtonByText(tree, "handCalibration.bias.plusStep").props.onPress();
      findButtonByText(
        tree,
        "handCalibration.measurement.steps.palm",
      ).props.onPress();
    });
    expect(handlers.onAdjustBiasFactor).toHaveBeenCalledWith(
      expect.any(Number),
      true,
    );
    expect(handlers.onToggleManualLock).toHaveBeenCalledWith("palm");

    pressButton(tree, "handCalibration.profile.resetArm");
    expect(handlers.onResetProfile).not.toHaveBeenCalled();
    pressButton(tree, "handCalibration.profile.resetConfirm");
    expect(handlers.onResetProfile).toHaveBeenCalledTimes(1);
    cleanupPanel(tree);
  });

  it("exports profile, rejects invalid import JSON, and double-confirms delete", () => {
    const { tree, handlers } = setupPanel();
    act(() => {
      tree.root
        .findByProps({ testID: "hand-calibration-profile-details-toggle" })
        .props.onPress();
    });
    pressButton(tree, "handCalibration.exportImport.exportButton");
    const afterExportInputs = getInputs(tree);
    expect(afterExportInputs.length).toBeGreaterThan(2);
    const importInput = afterExportInputs[afterExportInputs.length - 1];
    act(() => {
      importInput.props.onChangeText("{bad-json");
    });
    pressButton(tree, "handCalibration.exportImport.importButton");
    expect(handlers.onImportProfile).not.toHaveBeenCalled();

    pressButton(tree, "handCalibration.exportImport.deleteButton");
    expect(handlers.onDeleteProfile).not.toHaveBeenCalled();
    pressButton(tree, "handCalibration.exportImport.deleteConfirmActive");
    expect(handlers.onDeleteProfile).toHaveBeenCalledTimes(1);
    cleanupPanel(tree);
  });

  it("computes deterministic shadow styles and sanitizes invalid/NaN bias values", () => {
    const lightAlert = deriveProfileShadowStyle({
      isDark: false,
      needsRecalibration: true,
      confidence: 0.9,
    });
    const darkSubtle = deriveProfileShadowStyle({
      isDark: true,
      needsRecalibration: false,
      confidence: Number.NaN,
    });
    expect(lightAlert).toEqual({
      shadowColor: "#0f172a",
      shadowOpacity: 0.137,
      shadowRadius: 8,
      shadowOffset: { width: 0, height: 3 },
      elevation: 3,
    });
    expect(darkSubtle.shadowOpacity).toBeGreaterThan(0);
    expect(darkSubtle.shadowRadius).toBe(4);
    expect(darkSubtle.elevation).toBe(1);

    expect(sanitizeBiasAdjustment(Number.NaN, 0.02)).toBe(1.02);
    expect(sanitizeBiasAdjustment(1.2, 0.1)).toBe(1.2);
    expect(sanitizeBiasAdjustment(0.8, -0.1)).toBe(0.8);
  });
});
