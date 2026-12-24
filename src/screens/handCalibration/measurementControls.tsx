import React, { useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";
import Svg, { Circle, Line, Polygon } from "react-native-svg";
import { useTranslation } from "react-i18next";
import { Ionicons } from "@expo/vector-icons";
import { useColorScheme } from "nativewind";
import type {
  DominantHand,
  HandCalibrationSession,
} from "@/src/types/handCalibration";
import {
  INTERACTION_DEFAULTS,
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

  const activePrecisionStep: MeasurementStepKey =
    manualTab ??
    (shapeKind === "fist" || shapeKind === "thumb" || shapeKind === "palm"
      ? shapeKind
      : "palm");

  const { handMetrics, screenCalibration: screen } = props.session;
  const pxScale = Math.max(screen.pxPerMmX, 1);

  const handlePalmTap = (xPx: number, yPx: number) => {
    const xMm = Math.round((xPx / pxScale) * 10) / 10;
    const yMm = Math.round((yPx / pxScale) * 10) / 10;
    const nextPoints = [...palmPoints, { xMm, yMm }].slice(-8);
    setPalmPoints(nextPoints);
    const bounds = computePalmBoundsFromPoints(nextPoints);
    if (bounds) {
      props.onUpdatePalmMm(bounds.widthMm, bounds.lengthMm);
    }
  };

  const handleShapeScale = (nextScale: number) => {
    if (props.onApplyShapeScale) {
      props.onApplyShapeScale(shapeKind, nextScale);
    } else {
      props.onApplySilhouetteScale(nextScale);
    }
  };

  const thumbKeyDownProps =
    Platform.OS === "web"
      ? ({
          tabIndex: 0,
          onKeyDown: (e: {
            key?: string;
            shiftKey?: boolean;
            preventDefault?: () => void;
          }) => {
            if (
              e.key === "ArrowLeft" ||
              e.key === "ArrowRight" ||
              e.key === "ArrowUp" ||
              e.key === "ArrowDown"
            ) {
              e.preventDefault?.();
              props.onUpdateThumbLengthMm(
                computeThumbTipNudge(
                  handMetrics.thumb.lengthMm,
                  e.key,
                  Boolean(e.shiftKey),
                ),
              );
            }
          },
        } as Record<string, unknown>)
      : {};

  const thumbSpanPx = Math.min(
    padWidth - 48,
    Math.max(48, handMetrics.thumb.lengthMm * 2.4),
  );
  const thumbStartX = (padWidth - thumbSpanPx) / 2;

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
    thumbKeyDownProps,
    thumbStartX,
    thumbEndX: thumbStartX + thumbSpanPx,
    handMetrics,
    handlePalmTap,
    handleShapeScale,
    stepPalmWidth: (dir: -1 | 1) =>
      props.onUpdatePalmMm(
        stepMeasurementDimension(
          handMetrics.palm.widthMm,
          dir,
          MEASUREMENT_DIMENSION_BOUNDS.palmWidth,
        ),
        clampMeasurementDimension(
          handMetrics.palm.lengthMm,
          MEASUREMENT_DIMENSION_BOUNDS.palmLength,
        ),
      ),
    stepPalmLength: (dir: -1 | 1) =>
      props.onUpdatePalmMm(
        clampMeasurementDimension(
          handMetrics.palm.widthMm,
          MEASUREMENT_DIMENSION_BOUNDS.palmWidth,
        ),
        stepMeasurementDimension(
          handMetrics.palm.lengthMm,
          dir,
          MEASUREMENT_DIMENSION_BOUNDS.palmLength,
        ),
      ),
    stepFistWidth: (dir: -1 | 1) =>
      props.onUpdateFistMm(
        stepMeasurementDimension(
          handMetrics.fist.widthMm,
          dir,
          MEASUREMENT_DIMENSION_BOUNDS.fistWidth,
        ),
        clampMeasurementDimension(
          handMetrics.fist.lengthMm,
          MEASUREMENT_DIMENSION_BOUNDS.fistLength,
        ),
      ),
    stepFistLength: (dir: -1 | 1) =>
      props.onUpdateFistMm(
        clampMeasurementDimension(
          handMetrics.fist.widthMm,
          MEASUREMENT_DIMENSION_BOUNDS.fistWidth,
        ),
        stepMeasurementDimension(
          handMetrics.fist.lengthMm,
          dir,
          MEASUREMENT_DIMENSION_BOUNDS.fistLength,
        ),
      ),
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

export const HandPrecisionPanel: React.FC<{
  ctrl: HandMeasurementController;
}> = ({ ctrl }) => {
  const { t, handMetrics } = ctrl;
  const activeStep = ctrl.activePrecisionStep;

  return (
    <View className="mt-3 gap-4">
      <View className="flex-row gap-1 rounded-xl bg-neutral-100 p-1 dark:bg-neutral-900">
        {PRECISION_STEPS.map((key) => {
          const active = activeStep === key;
          return (
            <Pressable
              key={key}
              accessibilityRole="button"
              onPress={() => ctrl.setManualTab(key)}
              className={`min-h-[44px] flex-1 items-center justify-center rounded-lg px-1 ${
                active ? "bg-white dark:bg-neutral-800" : ""
              }`}
            >
              <Text
                numberOfLines={1}
                className={`text-xs font-semibold ${
                  active
                    ? "text-emerald-700 dark:text-emerald-400"
                    : "text-neutral-600 dark:text-neutral-400"
                }`}
              >
                {t(`handCalibration.measurement.steps.${key}`)}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {activeStep === "palm" ? (
        <View className="gap-3">
          <View className="flex-row items-center justify-between">
            <Text className="flex-1 text-xs text-neutral-600 dark:text-neutral-400">
              {t("handCalibration.measurement.palmHint")}
            </Text>
            <Text
              className="text-xs font-medium text-neutral-700 dark:text-neutral-300"
              style={{ fontVariant: ["tabular-nums"] }}
            >
              {t("handCalibration.measurement.palmPointsCount", {
                count: ctrl.palmPoints.length,
              })}
            </Text>
          </View>

          <Pressable
            accessibilityRole="button"
            onLayout={(e) => ctrl.setPadWidth(e.nativeEvent.layout.width)}
            onPress={(e) =>
              ctrl.handlePalmTap(
                e.nativeEvent.locationX ?? ctrl.padWidth / 2,
                e.nativeEvent.locationY ?? ctrl.padHeight / 2,
              )
            }
            style={{
              height: ctrl.padHeight,
              ...(Platform.OS === "web"
                ? ({ touchAction: "none", userSelect: "none" } as Record<
                    string,
                    unknown
                  >)
                : undefined),
            }}
            className="overflow-hidden rounded-2xl border border-neutral-200 bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900/70"
          >
            <Svg width={ctrl.padWidth} height={ctrl.padHeight}>
              {ctrl.palmPoints.length >= INTERACTION_DEFAULTS.palmMinPoints ? (
                <Polygon
                  points={ctrl.polygonPointsAttr}
                  fill="rgba(6, 214, 160, 0.16)"
                  stroke="#059669"
                  strokeWidth={2}
                />
              ) : null}
              {ctrl.palmPoints.map((pt, idx) => (
                <Circle
                  key={`${idx}-${pt.xMm}-${pt.yMm}`}
                  cx={pt.xMm * ctrl.pxScale}
                  cy={pt.yMm * ctrl.pxScale}
                  r={6}
                  fill="#059669"
                  stroke="#ffffff"
                  strokeWidth={2}
                />
              ))}
            </Svg>
          </Pressable>

          <MetricReadoutRow
            widthLabel={t("handCalibration.measurement.widthLabel")}
            widthVal={t("handCalibration.measurement.mmValue", {
              val: handMetrics.palm.widthMm.toFixed(1),
            })}
            lengthLabel={t("handCalibration.measurement.lengthLabel")}
            lengthVal={t("handCalibration.measurement.mmValue", {
              val: handMetrics.palm.lengthMm.toFixed(1),
            })}
            areaLabel={t("handCalibration.measurement.areaLabel")}
            areaVal={t("handCalibration.measurement.mm2Value", {
              val: Math.round(handMetrics.palm.areaMm2),
            })}
          />

          <FineTunePair
            label={t("handCalibration.measurement.widthLabel")}
            minusLabel={t("handCalibration.measurement.minus1Mm")}
            plusLabel={t("handCalibration.measurement.plus1Mm")}
            value={handMetrics.palm.widthMm}
            bounds={MEASUREMENT_DIMENSION_BOUNDS.palmWidth}
            onMinus={() => ctrl.stepPalmWidth(-1)}
            onPlus={() => ctrl.stepPalmWidth(1)}
          />
          <FineTunePair
            label={t("handCalibration.measurement.lengthLabel")}
            minusLabel={t("handCalibration.measurement.minus1Mm")}
            plusLabel={t("handCalibration.measurement.plus1Mm")}
            value={handMetrics.palm.lengthMm}
            bounds={MEASUREMENT_DIMENSION_BOUNDS.palmLength}
            onMinus={() => ctrl.stepPalmLength(-1)}
            onPlus={() => ctrl.stepPalmLength(1)}
          />

          <Pressable
            accessibilityRole="button"
            onPress={ctrl.clearPalmPoints}
            className="min-h-[44px] items-center justify-center rounded-xl border border-neutral-300 dark:border-neutral-700"
          >
            <Text className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
              {t("handCalibration.measurement.palmClearPoints")}
            </Text>
          </Pressable>
        </View>
      ) : null}

      {activeStep === "fist" ? (
        <View className="gap-3">
          <Text className="text-xs text-neutral-600 dark:text-neutral-400">
            {t("handCalibration.measurement.fistHint")}
          </Text>
          <MetricReadoutRow
            widthLabel={t("handCalibration.measurement.widthLabel")}
            widthVal={t("handCalibration.measurement.mmValue", {
              val: handMetrics.fist.widthMm.toFixed(1),
            })}
            lengthLabel={t("handCalibration.measurement.lengthLabel")}
            lengthVal={t("handCalibration.measurement.mmValue", {
              val: handMetrics.fist.lengthMm.toFixed(1),
            })}
            areaLabel={t("handCalibration.measurement.areaLabel")}
            areaVal={t("handCalibration.measurement.mm2Value", {
              val: Math.round(handMetrics.fist.areaMm2),
            })}
          />
          <FineTunePair
            label={t("handCalibration.measurement.widthLabel")}
            minusLabel={t("handCalibration.measurement.minus1Mm")}
            plusLabel={t("handCalibration.measurement.plus1Mm")}
            value={handMetrics.fist.widthMm}
            bounds={MEASUREMENT_DIMENSION_BOUNDS.fistWidth}
            onMinus={() => ctrl.stepFistWidth(-1)}
            onPlus={() => ctrl.stepFistWidth(1)}
          />
          <FineTunePair
            label={t("handCalibration.measurement.lengthLabel")}
            minusLabel={t("handCalibration.measurement.minus1Mm")}
            plusLabel={t("handCalibration.measurement.plus1Mm")}
            value={handMetrics.fist.lengthMm}
            bounds={MEASUREMENT_DIMENSION_BOUNDS.fistLength}
            onMinus={() => ctrl.stepFistLength(-1)}
            onPlus={() => ctrl.stepFistLength(1)}
          />
        </View>
      ) : null}

      {activeStep === "thumb" ? (
        <View className="gap-3">
          <Text className="text-xs text-neutral-600 dark:text-neutral-400">
            {t("handCalibration.measurement.thumbHint")}
          </Text>

          <View
            accessibilityLabel={t(
              "handCalibration.measurement.thumbKeyboardA11y",
            )}
            onLayout={(e) => ctrl.setPadWidth(e.nativeEvent.layout.width)}
            style={{
              height: 120,
              ...(Platform.OS === "web"
                ? ({ touchAction: "none", outlineStyle: "none" } as Record<
                    string,
                    unknown
                  >)
                : undefined),
            }}
            className="items-center justify-center rounded-2xl border border-neutral-200 bg-neutral-50 focus:border-emerald-600 dark:border-neutral-800 dark:bg-neutral-900/70"
            {...ctrl.thumbKeyDownProps}
          >
            <Svg width={ctrl.padWidth} height={100}>
              <Line
                x1={ctrl.thumbStartX}
                y1={50}
                x2={ctrl.thumbEndX}
                y2={50}
                stroke="#059669"
                strokeWidth={3}
              />
              <Circle
                cx={ctrl.thumbStartX}
                cy={50}
                r={9}
                fill="#059669"
                stroke="#ffffff"
                strokeWidth={2}
              />
              <Circle
                cx={ctrl.thumbEndX}
                cy={50}
                r={9}
                fill="#10b981"
                stroke="#ffffff"
                strokeWidth={2}
              />
            </Svg>
            <View
              pointerEvents="none"
              style={{
                position: "absolute",
                bottom: 8,
                left: 16,
                right: 16,
                flexDirection: "row",
                justifyContent: "space-between",
              }}
            >
              <Text className="text-[11px] text-neutral-500 dark:text-neutral-400">
                {t("handCalibration.measurement.thumbTipA")}
              </Text>
              <Text
                className="text-xs font-semibold text-emerald-700 dark:text-emerald-400"
                style={{ fontVariant: ["tabular-nums"] }}
              >
                {t("handCalibration.measurement.mmValue", {
                  val: handMetrics.thumb.lengthMm.toFixed(2),
                })}
              </Text>
              <Text className="text-[11px] text-neutral-500 dark:text-neutral-400">
                {t("handCalibration.measurement.thumbTipB")}
              </Text>
            </View>
          </View>

          <FineTunePair
            label={t("handCalibration.measurement.lengthLabel")}
            minusLabel={t("handCalibration.measurement.minus1Mm")}
            plusLabel={t("handCalibration.measurement.plus1Mm")}
            value={handMetrics.thumb.lengthMm}
            bounds={MEASUREMENT_DIMENSION_BOUNDS.thumbLength}
            onMinus={() => ctrl.stepThumbLength(-1)}
            onPlus={() => ctrl.stepThumbLength(1)}
          />
        </View>
      ) : null}

      {activeStep === "cuppedHand" ? (
        <View className="gap-3">
          <Text className="text-xs text-neutral-600 dark:text-neutral-400">
            {t("handCalibration.measurement.cuppedHint")}
          </Text>

          <View className="flex-row justify-between rounded-2xl border border-neutral-200 bg-neutral-50 p-4 dark:border-neutral-800 dark:bg-neutral-900/70">
            <StatColumn
              label={t("handCalibration.measurement.lowerLabel")}
              value={t("handCalibration.measurement.mmValue", {
                val: handMetrics.cuppedHand.lowerMm.toFixed(1),
              })}
            />
            <StatColumn
              label={t("handCalibration.measurement.medianLabel")}
              value={t("handCalibration.measurement.mmValue", {
                val: handMetrics.cuppedHand.medianMm.toFixed(1),
              })}
              emphasize
            />
            <StatColumn
              label={t("handCalibration.measurement.upperLabel")}
              value={t("handCalibration.measurement.mmValue", {
                val: handMetrics.cuppedHand.upperMm.toFixed(1),
              })}
            />
          </View>

          <View className="flex-row flex-wrap items-center gap-x-2 gap-y-1">
            <Text className="text-xs text-neutral-600 dark:text-neutral-400">
              {t("handCalibration.measurement.softDependencyLabel")}
            </Text>
            <Text className="text-xs text-neutral-400">
              {t("handCalibration.common.separator")}
            </Text>
            <Text
              className="text-xs text-neutral-600 dark:text-neutral-400"
              style={{ fontVariant: ["tabular-nums"] }}
            >
              {t("handCalibration.measurement.confidenceLabel", {
                pct: Math.round(handMetrics.cuppedHand.confidence * 100),
              })}
            </Text>
            <Text className="text-xs text-neutral-400">
              {t("handCalibration.common.separator")}
            </Text>
            <Text
              className="text-xs text-neutral-600 dark:text-neutral-400"
              style={{ fontVariant: ["tabular-nums"] }}
            >
              {t("handCalibration.measurement.spreadCapLabel", {
                pct: Math.round(handMetrics.cuppedHand.spreadConfidence * 100),
              })}
            </Text>
          </View>

          <View className="gap-1.5 border-t border-neutral-200 pt-3 dark:border-neutral-800">
            {handMetrics.cuppedHand.basisNotes.map((code) => (
              <Text
                key={code}
                className="text-xs text-neutral-600 dark:text-neutral-400"
              >
                {t(`handCalibration.measurement.basisNotes.${code}`)}
              </Text>
            ))}
          </View>
        </View>
      ) : null}
    </View>
  );
};
