import React from "react";
import { Platform, Pressable, ScrollView, Text, View } from "react-native";
import Svg, { Circle, G, Line, Path, Rect } from "react-native-svg";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { HAND_SILHOUETTE_PRESETS } from "@/src/utils/handCalibration";
import { SmoothRangeSlider } from "./SmoothRangeSlider";
import { SILHOUETTE_PRESET_KEYS } from "./silhouetteGeometry";
import type { SilhouetteController } from "./ResizableHandSilhouette";

export const SilhouetteTopBar: React.FC<{ ctrl: SilhouetteController }> = ({
  ctrl,
}) => {
  const { t } = useTranslation();
  return (
    <View className="flex-row items-center justify-between gap-2">
      <Text className="flex-1 text-xs leading-5 text-neutral-600 dark:text-neutral-400">
        {t(ctrl.config.hintKey)}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("handCalibration.silhouette.flipHandHint")}
        onPress={ctrl.toggleDominantHand}
        className="min-h-[38px] flex-row items-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-2.5 dark:border-neutral-700 dark:bg-neutral-900"
      >
        <Ionicons
          name="swap-horizontal-outline"
          size={14}
          color={ctrl.isDark ? "#34d399" : "#059669"}
        />
        <Text className="text-[11px] font-semibold text-neutral-800 dark:text-neutral-200">
          {t("handCalibration.silhouette.handBadge", {
            hand: t(
              ctrl.isLeftHand
                ? "handCalibration.profile.handLeft"
                : "handCalibration.profile.handRight",
            ),
          })}
        </Text>
      </Pressable>
    </View>
  );
};

export const SilhouetteCanvas: React.FC<{ ctrl: SilhouetteController }> = ({
  ctrl,
}) => {
  const { t } = useTranslation();
  const { stageGeometry, config, outlineColor, outlineFill, guideStroke } = ctrl;
  const { spec } = config;
  const {
    effectiveStageWidthPx: widthPx,
    effectiveStageHeightPx: heightPx,
    renderW,
    renderH,
    needsHorizontalScroll,
  } = stageGeometry;

  return (
    <View
      onLayout={(e) => ctrl.setStageWidth(e.nativeEvent.layout.width)}
      className="overflow-hidden rounded-2xl border border-neutral-200 bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900/70"
    >
      <View
        pointerEvents="none"
        className="absolute left-0 right-0 top-2.5 z-10 items-center"
      >
        <View className="flex-row items-center gap-2 rounded-full bg-white/95 px-3 py-1 shadow-sm dark:bg-neutral-900/95">
          <Text
            className="text-xs font-semibold text-emerald-700 dark:text-emerald-400"
            style={{ fontVariant: ["tabular-nums"] }}
          >
            {t("handCalibration.silhouette.scaleReadout", {
              pct: Math.round(ctrl.currentScale * 100),
            })}
          </Text>
          <Text className="text-[11px] text-neutral-400">
            {t("handCalibration.common.separator")}
          </Text>
          <Text
            className="text-[11px] font-medium text-neutral-700 dark:text-neutral-300"
            style={{ fontVariant: ["tabular-nums"] }}
          >
            {ctrl.badgeSizeLabel}
          </Text>
        </View>
      </View>

      <ScrollView
        horizontal
        scrollEnabled={needsHorizontalScroll}
        showsHorizontalScrollIndicator={needsHorizontalScroll}
        bounces={false}
        contentContainerStyle={{
          minWidth: "100%",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <View
          style={{
            width: widthPx,
            height: heightPx,
            ...(Platform.OS === "web"
              ? ({
                  touchAction: needsHorizontalScroll ? "pan-x" : "none",
                  userSelect: "none",
                  cursor: "ns-resize",
                  outlineStyle: "none",
                } as Record<string, unknown>)
              : undefined),
          }}
          className="items-center justify-end pb-3"
          {...ctrl.stageHandlers}
        >
          <Svg
            pointerEvents="none"
            width={widthPx}
            height={heightPx}
            style={{ position: "absolute", top: 0, left: 0 }}
          >
            <Line
              x1={widthPx / 2}
              y1={38}
              x2={widthPx / 2}
              y2={heightPx - 10}
              stroke={guideStroke}
              strokeWidth={1}
              strokeDasharray="4,6"
            />
            <Line
              x1={10}
              y1={heightPx / 2}
              x2={widthPx - 10}
              y2={heightPx / 2}
              stroke={guideStroke}
              strokeWidth={1}
              strokeDasharray="4,6"
            />
          </Svg>

          <View
            pointerEvents="none"
            style={{ width: renderW, height: renderH }}
            className="items-center justify-center"
          >
            <Svg
              width={renderW}
              height={renderH}
              viewBox={`0 0 ${spec.viewBoxW} ${spec.viewBoxH}`}
            >
              <G
                transform={
                  ctrl.isLeftHand
                    ? `translate(${spec.viewBoxW}, 0) scale(-1, 1)`
                    : undefined
                }
              >
                <Path
                  d={spec.outlinePath}
                  fill={outlineFill}
                  stroke={outlineColor}
                  strokeWidth={3}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
                {spec.detailPath ? (
                  <Path
                    d={spec.detailPath}
                    fill="none"
                    stroke={outlineColor}
                    strokeWidth={2}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    opacity={0.48}
                  />
                ) : null}
                <Line
                  x1={spec.hGuide.x1}
                  y1={spec.hGuide.y}
                  x2={spec.hGuide.x2}
                  y2={spec.hGuide.y}
                  stroke={outlineColor}
                  strokeWidth={1.75}
                  strokeDasharray="5,4"
                  opacity={0.78}
                />
                <Line
                  x1={spec.vGuide.x}
                  y1={spec.vGuide.y1}
                  x2={spec.vGuide.x}
                  y2={spec.vGuide.y2}
                  stroke={outlineColor}
                  strokeWidth={1.75}
                  strokeDasharray="5,4"
                  opacity={0.68}
                />
                {spec.thumbAnchors ? (
                  <>
                    <Circle
                      cx={spec.thumbAnchors.x1}
                      cy={spec.thumbAnchors.y1}
                      r={6}
                      fill={outlineColor}
                      stroke="#ffffff"
                      strokeWidth={2}
                    />
                    <Circle
                      cx={spec.thumbAnchors.x2}
                      cy={spec.thumbAnchors.y2}
                      r={6}
                      fill={outlineColor}
                      stroke="#ffffff"
                      strokeWidth={2}
                    />
                  </>
                ) : null}
                {spec.wristRect ? (
                  <Rect
                    x={spec.wristRect.x}
                    y={spec.wristRect.y}
                    width={spec.wristRect.w}
                    height={spec.wristRect.h}
                    rx={2}
                    fill={outlineColor}
                    opacity={0.6}
                  />
                ) : null}
              </G>
            </Svg>
          </View>
        </View>
      </ScrollView>
    </View>
  );
};

export const SilhouettePresetsAndReadout: React.FC<{
  ctrl: SilhouetteController;
}> = ({ ctrl }) => {
  const { t } = useTranslation();
  const { config, currentScale } = ctrl;

  return (
    <>
      <View className="flex-row gap-1.5">
        {SILHOUETTE_PRESET_KEYS.map((key) => {
          const presetScale = HAND_SILHOUETTE_PRESETS[key];
          const active = Math.abs(currentScale - presetScale) <= 0.06;
          return (
            <Pressable
              key={key}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => ctrl.applyPreset(key)}
              className={`min-h-[42px] flex-1 items-center justify-center rounded-xl border ${
                active
                  ? "border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40"
                  : "border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900"
              }`}
            >
              <Text
                className={`text-xs font-semibold ${
                  active
                    ? "text-emerald-700 dark:text-emerald-300"
                    : "text-neutral-700 dark:text-neutral-300"
                }`}
              >
                {t(`handCalibration.silhouette.presets.${key}`)}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <SmoothRangeSlider
        value={currentScale}
        min={config.minScale}
        max={config.maxScale}
        step={config.stepScale}
        onChange={ctrl.handleSliderChange}
        onDragStart={ctrl.handleSliderStart}
        onDragEnd={ctrl.handleSliderEnd}
        isRtl={ctrl.isRtl}
        label={t(config.sliderLabelKey)}
        formatValue={(v) =>
          t("handCalibration.silhouette.scaleReadout", {
            pct: Math.round(v * 100),
          })
        }
        accessibilityLabel={t(config.sliderA11yKey)}
        minusAccessibilityLabel={t("handCalibration.silhouette.shrinkButton")}
        plusAccessibilityLabel={t("handCalibration.silhouette.enlargeButton")}
      />

      <View className="flex-row justify-between rounded-xl border border-neutral-200 bg-white p-3 dark:border-neutral-800 dark:bg-neutral-900">
        <View className="items-center gap-0.5">
          <Text className="text-[11px] text-neutral-500 dark:text-neutral-400">
            {t("handCalibration.measurement.steps.palm")}
          </Text>
          <Text
            className="text-xs font-semibold text-neutral-900 dark:text-neutral-100"
            style={{ fontVariant: ["tabular-nums"] }}
          >
            {t("handCalibration.calibration.cardSizeReadout", {
              w: ctrl.footerPalm.widthMm.toFixed(0),
              h: ctrl.footerPalm.lengthMm.toFixed(0),
            })}
          </Text>
        </View>
        <View className="items-center gap-0.5">
          <Text className="text-[11px] text-neutral-500 dark:text-neutral-400">
            {t("handCalibration.measurement.steps.fist")}
          </Text>
          <Text
            className="text-xs font-semibold text-neutral-900 dark:text-neutral-100"
            style={{ fontVariant: ["tabular-nums"] }}
          >
            {t("handCalibration.measurement.mmValue", {
              val: ctrl.footerFist.widthMm.toFixed(0),
            })}
          </Text>
        </View>
        <View className="items-center gap-0.5">
          <Text className="text-[11px] text-neutral-500 dark:text-neutral-400">
            {t("handCalibration.measurement.steps.thumb")}
          </Text>
          <Text
            className="text-xs font-semibold text-neutral-900 dark:text-neutral-100"
            style={{ fontVariant: ["tabular-nums"] }}
          >
            {t("handCalibration.measurement.mmValue", {
              val: ctrl.footerThumb.lengthMm.toFixed(0),
            })}
          </Text>
        </View>
        <View className="items-center gap-0.5">
          <Text className="text-[11px] text-neutral-500 dark:text-neutral-400">
            {t("handCalibration.measurement.steps.cuppedHand")}
          </Text>
          <Text
            className="text-xs font-semibold text-emerald-700 dark:text-emerald-400"
            style={{ fontVariant: ["tabular-nums"] }}
          >
            {t("handCalibration.measurement.mmValue", {
              val: ctrl.cuppedMedianMm.toFixed(0),
            })}
          </Text>
        </View>
      </View>

      <Text className="text-center text-[11px] text-neutral-500 dark:text-neutral-400">
        {config.supportsThumbKeyboardNudge && Platform.OS === "web"
          ? t("handCalibration.silhouette.keyboardThumbNote")
          : t("handCalibration.silhouette.gestureHint")}
        {t("handCalibration.common.separator")}
        {t("handCalibration.silhouette.zoomNote", {
          ratio: ctrl.pxScaleX.toFixed(1),
        })}
      </Text>
    </>
  );
};
