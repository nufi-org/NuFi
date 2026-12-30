import React, { useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useColorScheme } from "nativewind";
import type {
  DominantHand,
  HandCalibrationSession,
} from "@/src/types/handCalibration";
import {
  computePalmBoundsFromPoints,
  computeThumbTipNudge,
  type MeasurementStepKey,
  type ResizableHandShapeKind,
  type TransientAnchorPoint,
} from "@/src/utils/handCalibration";
import { clampNumber } from "./calibrationFrame";

export interface HandMeasurementStageProps {
  session: HandCalibrationSession;
  splitMode: boolean;
  shapeKind?: ResizableHandShapeKind;
  onApplySilhouetteScale: (scale: number) => void;
  onApplyShapeScale?: (shapeKind: ResizableHandShapeKind, scale: number) => void;
  onGestureStart?: () => void;
  onGestureEnd?: () => void;
  onQuickToggleHand?: (nextHand: DominantHand) => void;
  onUpdatePalmMm: (widthMm: number, lengthMm: number) => void;
  onUpdateFistMm: (widthMm: number, lengthMm: number) => void;
  onUpdateThumbLengthMm: (lengthMm: number) => void;
  onUndo: () => void;
  canUndo: boolean;
}

export interface DimensionBoundsSpec {
  readonly min: number;
  readonly max: number;
  readonly step: number;
}

export const MEASUREMENT_DIMENSION_BOUNDS = {
  palmWidth: { min: 30, max: 180, step: 1 },
  palmLength: { min: 40, max: 220, step: 1 },
  fistWidth: { min: 40, max: 180, step: 1 },
  fistLength: { min: 40, max: 180, step: 1 },
  thumbLength: { min: 20, max: 110, step: 1 },
} as const satisfies Record<string, DimensionBoundsSpec>;

export const PRECISION_STEPS: readonly MeasurementStepKey[] = [
  "palm",
  "fist",
  "thumb",
  "cuppedHand",
];

export const clampMeasurementDimension = (
  value: number,
  bounds: DimensionBoundsSpec,
): number => clampNumber(value, bounds.min, bounds.max, bounds.min);

export const stepMeasurementDimension = (
  currentValue: number,
  direction: -1 | 1,
  bounds: DimensionBoundsSpec,
): number => {
  const safeBase = Number.isFinite(currentValue) ? currentValue : bounds.min;
  return clampNumber(
    safeBase + direction * bounds.step,
    bounds.min,
    bounds.max,
    bounds.min,
  );
};

export const isAtMinBound = (
  value: number,
  bounds: DimensionBoundsSpec,
): boolean => !Number.isFinite(value) || value <= bounds.min;

export const isAtMaxBound = (
  value: number,
  bounds: DimensionBoundsSpec,
): boolean => Number.isFinite(value) && value >= bounds.max;

export interface StatColumnProps {
  label: string;
  value: string;
  emphasize?: boolean;
}

export const StatColumn: React.FC<StatColumnProps> = ({
  label,
  value,
  emphasize,
}) => (
  <View className="items-center gap-1">
    <Text className="text-[11px] text-neutral-500 dark:text-neutral-400">
      {label}
    </Text>
    <Text
      className={`text-sm font-semibold ${
        emphasize
          ? "text-emerald-700 dark:text-emerald-400"
          : "text-neutral-900 dark:text-neutral-100"
      }`}
      style={{ fontVariant: ["tabular-nums"] }}
    >
      {value}
    </Text>
  </View>
);

export interface MetricReadoutRowProps {
  widthLabel: string;
  widthVal: string;
  lengthLabel: string;
  lengthVal: string;
  areaLabel: string;
  areaVal: string;
}

export const MetricReadoutRow: React.FC<MetricReadoutRowProps> = ({
  widthLabel,
  widthVal,
  lengthLabel,
  lengthVal,
  areaLabel,
  areaVal,
}) => (
  <View className="flex-row justify-between rounded-xl border border-neutral-200 bg-white p-3 dark:border-neutral-800 dark:bg-neutral-900">
    <StatColumn label={widthLabel} value={widthVal} />
    <StatColumn label={lengthLabel} value={lengthVal} />
    <StatColumn label={areaLabel} value={areaVal} emphasize />
  </View>
);

export interface FineTunePairProps {
  label: string;
  minusLabel: string;
  plusLabel: string;
  onMinus: () => void;
  onPlus: () => void;
  value?: number;
  bounds?: DimensionBoundsSpec;
  minusDisabled?: boolean;
  plusDisabled?: boolean;
}

export const FineTunePair: React.FC<FineTunePairProps> = ({
  label,
  minusLabel,
  plusLabel,
  onMinus,
  onPlus,
  value,
  bounds,
  minusDisabled,
  plusDisabled,
}) => {
  const isMinusDisabled =
    minusDisabled ??
    (value !== undefined && bounds ? isAtMinBound(value, bounds) : false);
  const isPlusDisabled =
    plusDisabled ??
    (value !== undefined && bounds ? isAtMaxBound(value, bounds) : false);

  return (
    <View className="flex-row items-center gap-2">
      <Text className="w-16 text-xs font-medium text-neutral-700 dark:text-neutral-300">
        {label}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: isMinusDisabled }}
        disabled={isMinusDisabled}
        onPress={onMinus}
        className={`min-h-[44px] flex-1 items-center justify-center rounded-xl border border-neutral-300 bg-white dark:border-neutral-700 dark:bg-neutral-900 ${
          isMinusDisabled ? "opacity-40" : ""
        }`}
      >
        <Text
          className="text-xs font-semibold text-neutral-900 dark:text-neutral-100"
          style={{ fontVariant: ["tabular-nums"] }}
        >
          {minusLabel}
        </Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: isPlusDisabled }}
        disabled={isPlusDisabled}
        onPress={onPlus}
        className={`min-h-[44px] flex-1 items-center justify-center rounded-xl border border-neutral-300 bg-white dark:border-neutral-700 dark:bg-neutral-900 ${
          isPlusDisabled ? "opacity-40" : ""
        }`}
      >
        <Text
          className="text-xs font-semibold text-neutral-900 dark:text-neutral-100"
          style={{ fontVariant: ["tabular-nums"] }}
        >
          {plusLabel}
        </Text>
      </Pressable>
    </View>
  );
};

export interface UndoButtonProps {
  label: string;
  disabled: boolean;
  onPress: () => void;
}

export const UndoButton: React.FC<UndoButtonProps> = ({
  label,
  disabled,
  onPress,
}) => {
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      className={`min-h-[44px] flex-row items-center justify-center gap-1.5 rounded-xl border px-3.5 ${
        disabled
          ? "border-neutral-200 opacity-40 dark:border-neutral-800"
          : "border-neutral-300 bg-white dark:border-neutral-700 dark:bg-neutral-900"
      }`}
    >
      <Ionicons
        name="arrow-undo-outline"
        size={15}
        color={isDark ? "#e5e5e5" : "#404040"}
      />
      <Text className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">
        {label}
      </Text>
    </Pressable>
  );
};

type ThumbArrowKey = "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown";

const THUMB_NUDGE_KEYS = new Set<string>([
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "ArrowDown",
]);

const isThumbNudgeKey = (key?: string): key is ThumbArrowKey =>
  key !== undefined && THUMB_NUDGE_KEYS.has(key);

const buildThumbKeyDownProps = (
  thumbLengthMm: number,
  onUpdateThumbLengthMm: (lengthMm: number) => void,
): Record<string, unknown> => {
  if (Platform.OS !== "web") return {};
  return {
    tabIndex: 0,
    onKeyDown: (e: {
      key?: string;
      shiftKey?: boolean;
      preventDefault?: () => void;
    }) => {
      if (!isThumbNudgeKey(e.key)) return;
      e.preventDefault?.();
      onUpdateThumbLengthMm(
        computeThumbTipNudge(thumbLengthMm, e.key, Boolean(e.shiftKey)),
      );
    },
  };
};

const stepDimensionPair = (params: {
  current: { widthMm: number; lengthMm: number };
  axis: "width" | "length";
  dir: -1 | 1;
  widthBounds: DimensionBoundsSpec;
  lengthBounds: DimensionBoundsSpec;
}): [number, number] =>
  params.axis === "width"
    ? [
        stepMeasurementDimension(params.current.widthMm, params.dir, params.widthBounds),
        clampMeasurementDimension(params.current.lengthMm, params.lengthBounds),
      ]
    : [
        clampMeasurementDimension(params.current.widthMm, params.widthBounds),
        stepMeasurementDimension(params.current.lengthMm, params.dir, params.lengthBounds),
      ];

const buildPairStepHandlers = (params: {
  current: { widthMm: number; lengthMm: number };
  widthBounds: DimensionBoundsSpec;
  lengthBounds: DimensionBoundsSpec;
  onUpdate: (widthMm: number, lengthMm: number) => void;
}) => ({
  width: (dir: -1 | 1) =>
    params.onUpdate(
      ...stepDimensionPair({
        current: params.current,
        axis: "width",
        dir,
        widthBounds: params.widthBounds,
        lengthBounds: params.lengthBounds,
      }),
    ),
  length: (dir: -1 | 1) =>
    params.onUpdate(
      ...stepDimensionPair({
        current: params.current,
        axis: "length",
        dir,
        widthBounds: params.widthBounds,
        lengthBounds: params.lengthBounds,
      }),
    ),
});

const resolveActivePrecisionStep = (
  manualTab: MeasurementStepKey | null,
  shapeKind: ResizableHandShapeKind,
): MeasurementStepKey => {
  if (manualTab) return manualTab;
  if (shapeKind === "fist") return "fist";
  if (shapeKind === "thumb") return "thumb";
  return "palm";
};

export const useHandMeasurementController = (props: HandMeasurementStageProps) => {
  const { t, i18n } = useTranslation();
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const isRtl = i18n.dir() === "rtl";
  const shapeKind = props.shapeKind ?? "hand";

  const [showPrecisionModes, setShowPrecisionModes] = useState(false);
  const [manualTab, setManualTab] = useState<MeasurementStepKey | null>(null);
  const [palmPoints, setPalmPoints] = useState<TransientAnchorPoint[]>([]);
  const [padWidth, setPadWidth] = useState(300);
  const padHeight = props.splitMode ? 170 : 210;
  const activePrecisionStep = resolveActivePrecisionStep(manualTab, shapeKind);

  const { handMetrics, screenCalibration: screen } = props.session;
  const pxScale = Math.max(screen.pxPerMmX, 1);

  const handlePalmTap = (xPx: number, yPx: number) => {
    const xMm = Math.round((xPx / pxScale) * 10) / 10;
    const yMm = Math.round((yPx / pxScale) * 10) / 10;
    const nextPoints = [...palmPoints, { xMm, yMm }].slice(-8);
    setPalmPoints(nextPoints);
    const bounds = computePalmBoundsFromPoints(nextPoints);
    if (bounds) props.onUpdatePalmMm(bounds.widthMm, bounds.lengthMm);
  };

  const handleShapeScale = (nextScale: number) => {
    if (props.onApplyShapeScale) {
      props.onApplyShapeScale(shapeKind, nextScale);
    } else {
      props.onApplySilhouetteScale(nextScale);
    }
  };

  const thumbSpanPx = Math.min(
    padWidth - 48,
    Math.max(48, handMetrics.thumb.lengthMm * 2.4),
  );
  const thumbStartX = (padWidth - thumbSpanPx) / 2;
  const palmSteppers = buildPairStepHandlers({
    current: handMetrics.palm,
    widthBounds: MEASUREMENT_DIMENSION_BOUNDS.palmWidth,
    lengthBounds: MEASUREMENT_DIMENSION_BOUNDS.palmLength,
    onUpdate: props.onUpdatePalmMm,
  });
  const fistSteppers = buildPairStepHandlers({
    current: handMetrics.fist,
    widthBounds: MEASUREMENT_DIMENSION_BOUNDS.fistWidth,
    lengthBounds: MEASUREMENT_DIMENSION_BOUNDS.fistLength,
    onUpdate: props.onUpdateFistMm,
  });

  return {
    t,
    isDark,
    isRtl,
    shapeKind,
    showPrecisionModes,
    togglePrecisionModes: () => setShowPrecisionModes((prev) => !prev),
    activePrecisionStep,
    setManualTab,
    palmPoints,
    clearPalmPoints: () => setPalmPoints([]),
    padWidth,
    setPadWidth,
    padHeight,
    pxScale,
    polygonPointsAttr: palmPoints
      .map((p) => `${p.xMm * pxScale},${p.yMm * pxScale}`)
      .join(" "),
    thumbKeyDownProps: buildThumbKeyDownProps(
      handMetrics.thumb.lengthMm,
      props.onUpdateThumbLengthMm,
    ),
    thumbStartX,
    thumbEndX: thumbStartX + thumbSpanPx,
    handMetrics,
    handlePalmTap,
    handleShapeScale,
    stepPalmWidth: palmSteppers.width,
    stepPalmLength: palmSteppers.length,
    stepFistWidth: fistSteppers.width,
    stepFistLength: fistSteppers.length,
    stepThumbLength: (dir: -1 | 1) =>
      props.onUpdateThumbLengthMm(
        stepMeasurementDimension(
          handMetrics.thumb.lengthMm,
          dir,
          MEASUREMENT_DIMENSION_BOUNDS.thumbLength,
        ),
      ),
  };
};

export type HandMeasurementController = ReturnType<
  typeof useHandMeasurementController
>;
