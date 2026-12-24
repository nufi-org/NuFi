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

describe("ProfileAndShadowPanel characterization", () => {
  it("renders status/shadow banners, validates labels, confirms hand switches, and runs export/import/delete", () => {
    const baseline = createDefaultHandCalibrationSession({
      calibrationId: "cal-prof-1",
      profileLabel: "Athlete",
      nowIso: "2026-12-20T00:00:00.000Z",
    });
    const session = {
      ...baseline,
      state: "needs_recheck" as const,
    };

    const onUpdateLabel = jest.fn();
    const onChangeDominantHand = jest.fn();
    const onToggleSecondaryHand = jest.fn();
    const onToggleManualLock = jest.fn();
    const onAdjustBiasFactor = jest.fn();
    const onResetProfile = jest.fn();
    const onImportProfile = jest.fn();
    const onDeleteProfile = jest.fn();

    let tree!: ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(
        <ProfileAndShadowPanel
          session={session}
          baselineSession={baseline}
          storageTier="mmkv"
          onUpdateLabel={onUpdateLabel}
          onChangeDominantHand={onChangeDominantHand}
          onToggleSecondaryHand={onToggleSecondaryHand}
          onToggleManualLock={onToggleManualLock}
          onAdjustBiasFactor={onAdjustBiasFactor}
          onResetProfile={onResetProfile}
          onImportProfile={onImportProfile}
          onDeleteProfile={onDeleteProfile}
        />,
      );
    });

    // Rejects PII label (e.g. email) and accepts valid label
    const inputs = tree.root.findAllByType(
      "TextInput" as unknown as React.ComponentType<Record<string, unknown>>,
    );
    act(() => {
      inputs[0].props.onChangeText("user@example.com");
    });
    act(() => {
      findButtonByText(tree, "handCalibration.profile.applyLabel").props.onPress();
    });
    expect(onUpdateLabel).not.toHaveBeenCalled();

    act(() => {
      inputs[0].props.onChangeText("Runner Profile");
    });
    act(() => {
      findButtonByText(tree, "handCalibration.profile.applyLabel").props.onPress();
    });
    expect(onUpdateLabel).toHaveBeenCalledWith("Runner Profile");

    // Two-step dominant hand change
    act(() => {
      findButtonByText(tree, "handCalibration.profile.handLeft").props.onPress();
    });
    expect(onChangeDominantHand).not.toHaveBeenCalled();
    act(() => {
      findButtonByText(
        tree,
        "handCalibration.profile.confirmDominantChange",
      ).props.onPress();
    });
    expect(onChangeDominantHand).toHaveBeenCalledWith("left");

    // Bias adjustments & manual locks
    act(() => {
      findButtonByText(tree, "handCalibration.bias.plusStep").props.onPress();
      findButtonByText(tree, "handCalibration.measurement.steps.palm").props.onPress();
    });
    expect(onAdjustBiasFactor).toHaveBeenCalledWith(expect.any(Number), true);
    expect(onToggleManualLock).toHaveBeenCalledWith("palm");

    // Double confirm reset
    act(() => {
      findButtonByText(tree, "handCalibration.profile.resetArm").props.onPress();
    });
    expect(onResetProfile).not.toHaveBeenCalled();
    act(() => {
      findButtonByText(
        tree,
        "handCalibration.profile.resetConfirm",
      ).props.onPress();
    });
    expect(onResetProfile).toHaveBeenCalledTimes(1);

    // Export produces JSON and invalid import shows error feedback without calling onImportProfile
    act(() => {
      findButtonByText(
        tree,
        "handCalibration.exportImport.exportButton",
      ).props.onPress();
    });
    const afterExportInputs = tree.root.findAllByType(
      "TextInput" as unknown as React.ComponentType<Record<string, unknown>>,
    );
    expect(afterExportInputs.length).toBeGreaterThan(2);
    const importInput = afterExportInputs[afterExportInputs.length - 1];
    act(() => {
      importInput.props.onChangeText("{bad-json");
    });
    act(() => {
      findButtonByText(
        tree,
        "handCalibration.exportImport.importButton",
      ).props.onPress();
    });
    expect(onImportProfile).not.toHaveBeenCalled();

    // Delete requires double confirmation when stored profile exists
    act(() => {
      findButtonByText(
        tree,
        "handCalibration.exportImport.deleteButton",
      ).props.onPress();
    });
    expect(onDeleteProfile).not.toHaveBeenCalled();
    act(() => {
      findButtonByText(
        tree,
        "handCalibration.exportImport.deleteConfirmActive",
      ).props.onPress();
    });
    expect(onDeleteProfile).toHaveBeenCalledTimes(1);

    act(() => {
      tree.unmount();
    });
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
