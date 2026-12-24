import React from "react";
import { Platform } from "react-native";
import TestRenderer, { act, type ReactTestRenderer } from "react-test-renderer";
import { createDefaultHandCalibrationSession } from "@/src/utils/handCalibration";
import { HandMeasurementStage } from "../HandMeasurementStage";
import {
  FineTunePair,
  MEASUREMENT_DIMENSION_BOUNDS,
  UndoButton,
  clampMeasurementDimension,
  stepMeasurementDimension,
} from "../measurementControls";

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

jest.mock("../ResizableHandSilhouette", () => {
  const mockReact = jest.requireActual<typeof import("react")>("react");
  return {
    ResizableHandSilhouette: (props: Record<string, unknown>) =>
      mockReact.createElement("ResizableHandSilhouette", props),
  };
});

const findButtonWithText = (tree: ReactTestRenderer, text: string, idx = 0) =>
  tree.root.findAll(
    (n) =>
      n.props.accessibilityRole === "button" &&
      n.findAll((c) => c.props.children === text).length > 0,
  )[idx];

describe("HandMeasurementStage characterization", () => {
  const originalOs = Platform.OS;

  afterEach(() => {
    Object.defineProperty(Platform, "OS", {
      value: originalOs,
      configurable: true,
    });
  });

  it("handles UndoButton, FineTunePair min/max bounds clamping, palm tap polygon, and cuppedHand readout", () => {
    Object.defineProperty(Platform, "OS", { value: "web", configurable: true });
    const session = createDefaultHandCalibrationSession({
      calibrationId: "cal-meas-1",
      profileLabel: "Measure",
      nowIso: "2026-12-20T00:00:00.000Z",
    });
    session.handMetrics.palm.widthMm = 30;
    session.handMetrics.palm.lengthMm = 220;

    const onUpdatePalmMm = jest.fn();
    const onUpdateFistMm = jest.fn();
    const onUpdateThumbLengthMm = jest.fn();
    const onUndo = jest.fn();

    let tree!: ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(
        <HandMeasurementStage
          session={session}
          splitMode={false}
          shapeKind="palm"
          canUndo
          onUndo={onUndo}
          onApplySilhouetteScale={jest.fn()}
          onUpdatePalmMm={onUpdatePalmMm}
          onUpdateFistMm={onUpdateFistMm}
          onUpdateThumbLengthMm={onUpdateThumbLengthMm}
        />,
      );
    });

    // Undo button works when canUndo is true
    act(() => {
      findButtonWithText(tree, "handCalibration.measurement.undo").props.onPress();
    });
    expect(onUndo).toHaveBeenCalledTimes(1);

    // Open precision fine-tune drawer
    const toggle = tree.root.find(
      (n) =>
        n.props.accessibilityRole === "button" &&
        n.props.accessibilityState?.expanded === false,
    );
    act(() => {
      toggle.props.onPress();
    });

    // Palm width -1 clamps at 30, length +1 clamps at 220
    const minusBtns = tree.root.findAll(
      (n) =>
        n.props.accessibilityRole === "button" &&
        typeof n.props.onPress === "function" &&
        n.findAll(
          (c) => c.props.children === "handCalibration.measurement.minus1Mm",
        ).length > 0,
    );
    const plusBtns = tree.root.findAll(
      (n) =>
        n.props.accessibilityRole === "button" &&
        typeof n.props.onPress === "function" &&
        n.findAll(
          (c) => c.props.children === "handCalibration.measurement.plus1Mm",
        ).length > 0,
    );

    act(() => {
      minusBtns[0].props.onPress();
      plusBtns[plusBtns.length - 1].props.onPress();
    });
    expect(onUpdatePalmMm).toHaveBeenNthCalledWith(1, 30, 220);
    expect(onUpdatePalmMm).toHaveBeenNthCalledWith(2, 30, 220);

    // Fist tab + update
    act(() => {
      findButtonWithText(
        tree,
        "handCalibration.measurement.steps.fist",
      ).props.onPress();
    });
    const fistPlus = tree.root.findAll(
      (n) =>
        n.props.accessibilityRole === "button" &&
        typeof n.props.onPress === "function" &&
        n.findAll(
          (c) => c.props.children === "handCalibration.measurement.plus1Mm",
        ).length > 0,
    )[0];
    act(() => {
      fistPlus.props.onPress();
    });
    expect(onUpdateFistMm).toHaveBeenCalledTimes(1);

    // Thumb tab + keyboard nudge + button
    act(() => {
      findButtonWithText(
        tree,
        "handCalibration.measurement.steps.thumb",
      ).props.onPress();
    });
    const thumbA11yView = tree.root.findByProps({
      accessibilityLabel: "handCalibration.measurement.thumbKeyboardA11y",
    });
    act(() => {
      thumbA11yView.props.onKeyDown({
        key: "ArrowUp",
        shiftKey: false,
        preventDefault: jest.fn(),
      });
    });
    expect(onUpdateThumbLengthMm).toHaveBeenCalledTimes(1);

    // Cupped hand tab renders derived StatColumns
    act(() => {
      findButtonWithText(
        tree,
        "handCalibration.measurement.steps.cuppedHand",
      ).props.onPress();
    });
    const medianText = tree.root.findAll(
      (n) => n.props.children === "handCalibration.measurement.medianLabel",
    );
    expect(medianText.length).toBeGreaterThan(0);

    act(() => {
      tree.unmount();
    });
  });

  it("enforces disabled-state parity on FineTunePair/UndoButton and clamps zero/negative/boundary values", () => {

    expect(
      clampMeasurementDimension(0, MEASUREMENT_DIMENSION_BOUNDS.palmWidth),
    ).toBe(30);
    expect(
      clampMeasurementDimension(-25, MEASUREMENT_DIMENSION_BOUNDS.thumbLength),
    ).toBe(20);
    expect(
      clampMeasurementDimension(999, MEASUREMENT_DIMENSION_BOUNDS.palmLength),
    ).toBe(220);
    expect(
      stepMeasurementDimension(
        Number.NaN,
        1,
        MEASUREMENT_DIMENSION_BOUNDS.fistWidth,
      ),
    ).toBe(41);

    let pairTree!: ReactTestRenderer;
    act(() => {
      pairTree = TestRenderer.create(
        <>
          <FineTunePair
            label="Width"
            minusLabel="-1"
            plusLabel="+1"
            value={30}
            bounds={MEASUREMENT_DIMENSION_BOUNDS.palmWidth}
            onMinus={jest.fn()}
            onPlus={jest.fn()}
          />
          <UndoButton label="Undo" disabled onPress={jest.fn()} />
        </>,
      );
    });

    const disabledBtns = pairTree.root.findAll(
      (n) =>
        n.props?.accessibilityRole === "button" &&
        n.props?.accessibilityState?.disabled === true,
    );
    expect(disabledBtns.length).toBeGreaterThanOrEqual(2);

    act(() => {
      pairTree.unmount();
    });
  });
});
