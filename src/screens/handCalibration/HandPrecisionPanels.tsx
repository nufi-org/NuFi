import React from "react";
import { Platform, Pressable, Text, View } from "react-native";
import Svg, { Circle, Line, Polygon } from "react-native-svg";
import { INTERACTION_DEFAULTS } from "@/src/utils/handCalibration";
import {
  FineTunePair,
  MEASUREMENT_DIMENSION_BOUNDS,
  MetricReadoutRow,
  PRECISION_STEPS,
  StatColumn,
  type HandMeasurementController,
} from "./measurementControls";

const PrecisionStepTabs: React.FC<{ ctrl: HandMeasurementController }> = ({
  ctrl,
}) => (
  <View className="flex-row gap-1 rounded-xl bg-neutral-100 p-1 dark:bg-neutral-900">
    {PRECISION_STEPS.map((key) => {
      const active = ctrl.activePrecisionStep === key;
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
            {ctrl.t(`handCalibration.measurement.steps.${key}`)}
          </Text>
        </Pressable>
      );
    })}
  </View>
);

const PalmStepPanel: React.FC<{ ctrl: HandMeasurementController }> = ({
  ctrl,
}) => {
  const { t, handMetrics } = ctrl;
  return (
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
  );
};

const FistStepPanel: React.FC<{ ctrl: HandMeasurementController }> = ({
  ctrl,
}) => {
  const { t, handMetrics } = ctrl;
  return (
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
  );
};

const ThumbStepPanel: React.FC<{ ctrl: HandMeasurementController }> = ({
  ctrl,
}) => {
  const { t, handMetrics } = ctrl;
  return (
    <View className="gap-3">
      <Text className="text-xs text-neutral-600 dark:text-neutral-400">
        {t("handCalibration.measurement.thumbHint")}
      </Text>

      <View
        accessibilityLabel={t("handCalibration.measurement.thumbKeyboardA11y")}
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
  );
};

const CuppedHandStepPanel: React.FC<{ ctrl: HandMeasurementController }> = ({
  ctrl,
}) => {
  const { t, handMetrics } = ctrl;
  return (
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
  );
};

export const HandPrecisionPanel: React.FC<{
  ctrl: HandMeasurementController;
}> = ({ ctrl }) => (
  <View className="mt-3 gap-4">
    <PrecisionStepTabs ctrl={ctrl} />
    {ctrl.activePrecisionStep === "palm" ? <PalmStepPanel ctrl={ctrl} /> : null}
    {ctrl.activePrecisionStep === "fist" ? <FistStepPanel ctrl={ctrl} /> : null}
    {ctrl.activePrecisionStep === "thumb" ? <ThumbStepPanel ctrl={ctrl} /> : null}
    {ctrl.activePrecisionStep === "cuppedHand" ? (
      <CuppedHandStepPanel ctrl={ctrl} />
    ) : null}
  </View>
);
