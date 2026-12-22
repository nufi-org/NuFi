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
import { ResizableHandSilhouette } from "./ResizableHandSilhouette";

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

const STEPS: readonly MeasurementStepKey[] = [
  "palm",
  "fist",
  "thumb",
  "cuppedHand",
];

export const HandMeasurementStage: React.FC<HandMeasurementStageProps> = ({
  session,
  splitMode,
  shapeKind = "hand",
  onApplySilhouetteScale,
  onApplyShapeScale,
  onGestureStart,
  onGestureEnd,
  onQuickToggleHand,
  onUpdatePalmMm,
  onUpdateFistMm,
  onUpdateThumbLengthMm,
  onUndo,
  canUndo,
}) => {
  const { t, i18n } = useTranslation();
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const isRtl = i18n.dir() === "rtl";

  // Progressive disclosure: Resizable visual shape is primary; precision mm controls stay one tap away
  const [showPrecisionModes, setShowPrecisionModes] = useState(false);
  const [manualTab, setManualTab] = useState<MeasurementStepKey | null>(null);
  // Transient in-memory palm points ONLY (never persisted to storage)
  const [palmPoints, setPalmPoints] = useState<TransientAnchorPoint[]>([]);
  const [padWidth, setPadWidth] = useState(300);
  const padHeight = splitMode ? 170 : 210;

  const activePrecisionStep: MeasurementStepKey =
    manualTab ??
    (shapeKind === "fist" || shapeKind === "thumb" || shapeKind === "palm"
      ? shapeKind
      : "palm");

  const { handMetrics, screenCalibration: screen } = session;
  const pxScale = Math.max(screen.pxPerMmX, 1);

  const handlePalmTap = (xPx: number, yPx: number) => {
    const xMm = Math.round((xPx / pxScale) * 10) / 10;
    const yMm = Math.round((yPx / pxScale) * 10) / 10;
    const nextPoints = [...palmPoints, { xMm, yMm }].slice(-8);
    setPalmPoints(nextPoints);
    const bounds = computePalmBoundsFromPoints(nextPoints);
    if (bounds) {
      onUpdatePalmMm(bounds.widthMm, bounds.lengthMm);
    }
  };

  const thumbKeyDownProps =
    Platform.OS === "web"
      ? ({
          tabIndex: 0,
          onKeyDown: (e: any) => {
            if (
              e.key === "ArrowLeft" ||
              e.key === "ArrowRight" ||
              e.key === "ArrowUp" ||
              e.key === "ArrowDown"
            ) {
              e.preventDefault?.();
              const nextLen = computeThumbTipNudge(
                handMetrics.thumb.lengthMm,
                e.key,
                Boolean(e.shiftKey),
              );
              onUpdateThumbLengthMm(nextLen);
            }
          },
        } as Record<string, unknown>)
      : {};

  const polygonPointsAttr = palmPoints
    .map((p) => `${p.xMm * pxScale},${p.yMm * pxScale}`)
    .join(" ");

  const thumbSpanPx = Math.min(
    padWidth - 48,
    Math.max(48, handMetrics.thumb.lengthMm * 2.4),
  );
  const thumbStartX = (padWidth - thumbSpanPx) / 2;
  const thumbEndX = thumbStartX + thumbSpanPx;

  const handleShapeScale = (nextScale: number) => {
    if (onApplyShapeScale) {
      onApplyShapeScale(shapeKind, nextScale);
    } else {
      onApplySilhouetteScale(nextScale);
    }
  };

  return (
    <View className="gap-4">
      {/* Consistency warning inline notice (only shown when triggered) */}
      {handMetrics.consistencyWarning ? (
        <View className="flex-row items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 dark:border-amber-800/50 dark:bg-amber-950/30">
          <Ionicons
            name="warning-outline"
            size={18}
            color={isDark ? "#fbbf24" : "#b45309"}
          />
          <Text className="flex-1 text-xs font-medium text-amber-800 dark:text-amber-300">
            {t(
              `handCalibration.measurement.consistencyWarnings.${handMetrics.consistencyWarning.code}`,
            )}
          </Text>
        </View>
      ) : null}

      {/* PRIMARY DEFAULT: Interactive Resizable Shape (Hand / Palm / Fist / Thumb) */}
      <ResizableHandSilhouette
        session={session}
        splitMode={splitMode}
        isRtl={isRtl}
        shapeKind={shapeKind}
        onApplySilhouetteScale={handleShapeScale}
        onThumbNudgeMm={onUpdateThumbLengthMm}
        onGestureStart={onGestureStart}
        onGestureEnd={onGestureEnd}
        onQuickToggleHand={onQuickToggleHand}
      />

      {/* Compact secondary bar: Undo + Progressive Disclosure for manual mm precision */}
      <View className="border-t border-neutral-200 pt-2 dark:border-neutral-800">
        <View className="flex-row items-center gap-2">
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: showPrecisionModes }}
            onPress={() => setShowPrecisionModes((prev) => !prev)}
            className="min-h-[44px] flex-1 flex-row items-center justify-between rounded-xl px-1"
          >
            <Text className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
              {t("handCalibration.flow.precisionFineTuneToggle")}
            </Text>
            <Ionicons
              name={showPrecisionModes ? "chevron-up" : "chevron-down"}
              size={18}
              color={isDark ? "#a3a3a3" : "#525252"}
            />
          </Pressable>
          <UndoButton
            label={t("handCalibration.measurement.undo")}
            disabled={!canUndo}
            onPress={onUndo}
          />
        </View>

        {showPrecisionModes ? (
          <View className="mt-3 gap-4">
            {/* Step selector (3 direct + 1 derived) */}
            <View className="flex-row gap-1 rounded-xl bg-neutral-100 p-1 dark:bg-neutral-900">
              {STEPS.map((key) => {
                const active = activePrecisionStep === key;
                return (
                  <Pressable
                    key={key}
                    accessibilityRole="button"
                    onPress={() => setManualTab(key)}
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

            {/* PRECISION STEP 1: Palm (min 3 points, ±1 mm) */}
            {activePrecisionStep === "palm" ? (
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
                      count: palmPoints.length,
                    })}
                  </Text>
                </View>

                <Pressable
                  accessibilityRole="button"
                  onLayout={(e) => setPadWidth(e.nativeEvent.layout.width)}
                  onPress={(e) =>
                    handlePalmTap(
                      e.nativeEvent.locationX ?? padWidth / 2,
                      e.nativeEvent.locationY ?? padHeight / 2,
                    )
                  }
                  style={{
                    height: padHeight,
                    ...(Platform.OS === "web"
                      ? ({ touchAction: "none", userSelect: "none" } as any)
                      : undefined),
                  }}
                  className="overflow-hidden rounded-2xl border border-neutral-200 bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900/70"
                >
                  <Svg width={padWidth} height={padHeight}>
                    {palmPoints.length >= INTERACTION_DEFAULTS.palmMinPoints ? (
                      <Polygon
                        points={polygonPointsAttr}
                        fill="rgba(6, 214, 160, 0.16)"
                        stroke="#059669"
                        strokeWidth={2}
                      />
                    ) : null}
                    {palmPoints.map((pt, idx) => (
                      <Circle
                        key={`${idx}-${pt.xMm}-${pt.yMm}`}
                        cx={pt.xMm * pxScale}
                        cy={pt.yMm * pxScale}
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
                  onMinus={() =>
                    onUpdatePalmMm(
                      Math.max(30, handMetrics.palm.widthMm - 1),
                      handMetrics.palm.lengthMm,
                    )
                  }
                  onPlus={() =>
                    onUpdatePalmMm(
                      Math.min(180, handMetrics.palm.widthMm + 1),
                      handMetrics.palm.lengthMm,
                    )
                  }
                />
                <FineTunePair
                  label={t("handCalibration.measurement.lengthLabel")}
                  minusLabel={t("handCalibration.measurement.minus1Mm")}
                  plusLabel={t("handCalibration.measurement.plus1Mm")}
                  onMinus={() =>
                    onUpdatePalmMm(
                      handMetrics.palm.widthMm,
                      Math.max(40, handMetrics.palm.lengthMm - 1),
                    )
                  }
                  onPlus={() =>
                    onUpdatePalmMm(
                      handMetrics.palm.widthMm,
                      Math.min(220, handMetrics.palm.lengthMm + 1),
                    )
                  }
                />

                <Pressable
                  accessibilityRole="button"
                  onPress={() => setPalmPoints([])}
                  className="min-h-[44px] items-center justify-center rounded-xl border border-neutral-300 dark:border-neutral-700"
                >
                  <Text className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                    {t("handCalibration.measurement.palmClearPoints")}
                  </Text>
                </Pressable>
              </View>
            ) : null}

            {/* PRECISION STEP 2: Fist (projected proxy, ±1 mm) */}
            {activePrecisionStep === "fist" ? (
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
                  onMinus={() =>
                    onUpdateFistMm(
                      Math.max(40, handMetrics.fist.widthMm - 1),
                      handMetrics.fist.lengthMm,
                    )
                  }
                  onPlus={() =>
                    onUpdateFistMm(
                      Math.min(180, handMetrics.fist.widthMm + 1),
                      handMetrics.fist.lengthMm,
                    )
                  }
                />
                <FineTunePair
                  label={t("handCalibration.measurement.lengthLabel")}
                  minusLabel={t("handCalibration.measurement.minus1Mm")}
                  plusLabel={t("handCalibration.measurement.plus1Mm")}
                  onMinus={() =>
                    onUpdateFistMm(
                      handMetrics.fist.widthMm,
                      Math.max(40, handMetrics.fist.lengthMm - 1),
                    )
                  }
                  onPlus={() =>
                    onUpdateFistMm(
                      handMetrics.fist.widthMm,
                      Math.min(180, handMetrics.fist.lengthMm + 1),
                    )
                  }
                />
              </View>
            ) : null}

            {/* PRECISION STEP 3: Thumb (explicit tip separation, Arrow + Shift) */}
            {activePrecisionStep === "thumb" ? (
              <View className="gap-3">
                <Text className="text-xs text-neutral-600 dark:text-neutral-400">
                  {t("handCalibration.measurement.thumbHint")}
                </Text>

                <View
                  accessibilityLabel={t(
                    "handCalibration.measurement.thumbKeyboardA11y",
                  )}
                  onLayout={(e) => setPadWidth(e.nativeEvent.layout.width)}
                  style={{
                    height: 120,
                    ...(Platform.OS === "web"
                      ? ({ touchAction: "none", outlineStyle: "none" } as any)
                      : undefined),
                  }}
                  className="items-center justify-center rounded-2xl border border-neutral-200 bg-neutral-50 focus:border-emerald-600 dark:border-neutral-800 dark:bg-neutral-900/70"
                  {...(thumbKeyDownProps as any)}
                >
                  <Svg width={padWidth} height={100}>
                    <Line
                      x1={thumbStartX}
                      y1={50}
                      x2={thumbEndX}
                      y2={50}
                      stroke="#059669"
                      strokeWidth={3}
                    />
                    <Circle
                      cx={thumbStartX}
                      cy={50}
                      r={9}
                      fill="#059669"
                      stroke="#ffffff"
                      strokeWidth={2}
                    />
                    <Circle
                      cx={thumbEndX}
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
                  onMinus={() =>
                    onUpdateThumbLengthMm(
                      Math.max(20, handMetrics.thumb.lengthMm - 1),
                    )
                  }
                  onPlus={() =>
                    onUpdateThumbLengthMm(
                      Math.min(110, handMetrics.thumb.lengthMm + 1),
                    )
                  }
                />
              </View>
            ) : null}

            {/* PRECISION STEP 4: Cupped Hand (auto-derived range, soft dependency on palm) */}
            {activePrecisionStep === "cuppedHand" ? (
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
        ) : null}
      </View>
    </View>
  );
};

const StatColumn: React.FC<{
  label: string;
  value: string;
  emphasize?: boolean;
}> = ({ label, value, emphasize }) => (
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

const MetricReadoutRow: React.FC<{
  widthLabel: string;
  widthVal: string;
  lengthLabel: string;
  lengthVal: string;
  areaLabel: string;
  areaVal: string;
}> = ({ widthLabel, widthVal, lengthLabel, lengthVal, areaLabel, areaVal }) => (
  <View className="flex-row justify-between rounded-xl border border-neutral-200 bg-white p-3 dark:border-neutral-800 dark:bg-neutral-900">
    <StatColumn label={widthLabel} value={widthVal} />
    <StatColumn label={lengthLabel} value={lengthVal} />
    <StatColumn label={areaLabel} value={areaVal} emphasize />
  </View>
);

const FineTunePair: React.FC<{
  label: string;
  minusLabel: string;
  plusLabel: string;
  onMinus: () => void;
  onPlus: () => void;
}> = ({ label, minusLabel, plusLabel, onMinus, onPlus }) => (
  <View className="flex-row items-center gap-2">
    <Text className="w-16 text-xs font-medium text-neutral-700 dark:text-neutral-300">
      {label}
    </Text>
    <Pressable
      accessibilityRole="button"
      onPress={onMinus}
      className="min-h-[44px] flex-1 items-center justify-center rounded-xl border border-neutral-300 bg-white dark:border-neutral-700 dark:bg-neutral-900"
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
      onPress={onPlus}
      className="min-h-[44px] flex-1 items-center justify-center rounded-xl border border-neutral-300 bg-white dark:border-neutral-700 dark:bg-neutral-900"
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

const UndoButton: React.FC<{
  label: string;
  disabled: boolean;
  onPress: () => void;
}> = ({ label, disabled, onPress }) => {
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  return (
    <Pressable
      accessibilityRole="button"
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

export default HandMeasurementStage;
