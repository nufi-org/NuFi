import React from "react";
import { Platform, Pressable, ScrollView, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { INTERACTION_DEFAULTS } from "@/src/utils/handCalibration";
import { DualRulersOverlay } from "./DualRulersOverlay";
import { SmoothRangeSlider } from "./SmoothRangeSlider";
import { CARD_METHOD_OPTIONS } from "./cardCalibrationGestures";
import type { CardCalibrationController } from "./cardCalibrationController";

const CARD_CORNER_BRACKETS = [
  { key: "tl", pos: { top: -2, left: -2, borderTopWidth: 4, borderLeftWidth: 4 }, corner: "borderTopLeftRadius" },
  { key: "tr", pos: { top: -2, right: -2, borderTopWidth: 4, borderRightWidth: 4 }, corner: "borderTopRightRadius" },
  { key: "bl", pos: { bottom: -2, left: -2, borderBottomWidth: 4, borderLeftWidth: 4 }, corner: "borderBottomLeftRadius" },
  { key: "br", pos: { bottom: -2, right: -2, borderBottomWidth: 4, borderRightWidth: 4 }, corner: "borderBottomRightRadius" },
] as const;

export const CardStageSurface: React.FC<{ ctrl: CardCalibrationController }> = ({
  ctrl,
}) => {
  const { t } = useTranslation();
  const { frame, screen, isRtl, touchState } = ctrl;
  const { card, stage } = frame;
  const isTouchMode = screen.method === "card_touch";
  const bracketRadius = Math.max(4, card.cornerRadiusPx);

  return (
    <View
      onLayout={(e) => ctrl.setStageWidth(e.nativeEvent.layout.width)}
      className="overflow-hidden rounded-2xl border border-neutral-200 bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900/70"
    >
      <View
        pointerEvents="none"
        className="absolute left-0 right-0 top-6 z-10 items-center"
      >
        <View className="flex-row items-center gap-1.5 rounded-full bg-white/95 px-3 py-1 shadow-sm dark:bg-neutral-900/95">
          <Text
            className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400"
            style={{ fontVariant: ["tabular-nums"] }}
          >
            {t("handCalibration.calibration.cardSizeReadout", {
              w: card.widthMm.toFixed(1),
              h: card.heightMm.toFixed(1),
            })}
          </Text>
        </View>
      </View>

      <ScrollView
        horizontal
        scrollEnabled={stage.needsHorizontalScroll}
        showsHorizontalScrollIndicator={stage.needsHorizontalScroll}
        bounces={false}
        contentContainerStyle={{
          minWidth: "100%",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <View
          style={{
            width: stage.effectiveStageWidthPx,
            height: stage.effectiveStageHeightPx,
            ...(Platform.OS === "web"
              ? ({
                  touchAction: isTouchMode
                    ? "none"
                    : stage.needsHorizontalScroll
                      ? "pan-x"
                      : "none",
                  userSelect: "none",
                  cursor: isTouchMode ? "crosshair" : "ns-resize",
                } as Record<string, unknown>)
              : undefined),
          }}
          className="items-center justify-center"
          {...ctrl.surfaceHandlers}
        >
          <DualRulersOverlay
            widthPx={stage.effectiveStageWidthPx}
            heightPx={stage.effectiveStageHeightPx}
            pxPerMmX={card.rulerPxPerMmX}
            pxPerMmY={card.rulerPxPerMmY}
            safeAreaInsets={screen.safeAreaInsets}
            isRtl={isRtl}
          />

          <View
            pointerEvents="none"
            style={{
              width: card.widthPx,
              height: card.heightPx,
              borderRadius: card.cornerRadiusPx,
              marginTop: 12,
            }}
            className="items-center justify-center border-2 border-emerald-600 bg-emerald-500/10 px-3"
          >
            {CARD_CORNER_BRACKETS.map((b) => (
              <View
                key={b.key}
                style={{
                  position: "absolute",
                  width: 14,
                  height: 14,
                  ...b.pos,
                  [b.corner]: bracketRadius,
                }}
                className="border-emerald-700 dark:border-emerald-400"
              />
            ))}
            <Text
              className="text-center text-xs font-semibold text-emerald-800 dark:text-emerald-300"
              style={{ fontVariant: ["tabular-nums"] }}
            >
              {t("handCalibration.calibration.cardSizeReadout", {
                w: card.widthMm.toFixed(1),
                h: card.heightMm.toFixed(1),
              })}
            </Text>
            <Text className="mt-1 text-center text-[11px] text-emerald-700/80 dark:text-emerald-300/80">
              {t("handCalibration.calibration.cornerRangeLabel")}
            </Text>
          </View>

          {isTouchMode
            ? Object.values(touchState.classifiedPoints).map((pt) =>
                pt ? (
                  <View
                    key={pt.classification}
                    pointerEvents="none"
                    style={{
                      position: "absolute",
                      left: pt.xPx - 7,
                      top: pt.yPx - 7,
                      width: 14,
                      height: 14,
                      borderRadius: 7,
                    }}
                    className="border-2 border-white bg-emerald-600"
                  />
                ) : null,
              )
            : null}
        </View>
      </ScrollView>
    </View>
  );
};

export const CardContextualNotices: React.FC<{
  ctrl: CardCalibrationController;
}> = ({ ctrl }) => {
  const { t } = useTranslation();
  const { screen, isDark, splitMode, frame, onRotate90 } = ctrl;

  return (
    <>
      {screen.orientationDeg === 0 &&
      frame.card.exceedsStageWidth &&
      screen.method !== "card_touch" ? (
        <Pressable
          accessibilityRole="button"
          onPress={onRotate90}
          className="min-h-[40px] flex-row items-center justify-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-3 dark:border-emerald-800/60 dark:bg-emerald-950/30"
        >
          <Ionicons
            name="refresh-outline"
            size={15}
            color={isDark ? "#34d399" : "#059669"}
          />
          <Text className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
            {t("handCalibration.flow.rotateForPhoneFit")}
          </Text>
        </Pressable>
      ) : null}
      {screen.method === "device" ? (
        <Text className="text-xs text-amber-700 dark:text-amber-400">
          {t("handCalibration.calibration.deviceFallbackNote")}
        </Text>
      ) : null}
      {screen.method === "non_standard_card" ? (
        <Text className="text-xs text-amber-700 dark:text-amber-400">
          {t("handCalibration.calibration.nonStandardNote")}
        </Text>
      ) : null}
      {splitMode ? (
        <Text className="text-xs text-neutral-500 dark:text-neutral-400">
          {t("handCalibration.calibration.splitModeNote")}
        </Text>
      ) : null}
    </>
  );
};

export const CardTouchCaptureControls: React.FC<{
  ctrl: CardCalibrationController;
}> = ({ ctrl }) => {
  const { t } = useTranslation();
  const { touchState, capturedCorners, estimatedFromTouch, isDark } = ctrl;

  return (
    <View className="gap-3">
      <View className="h-2 overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800">
        <View
          style={{ width: `${Math.round(touchState.dwellProgress * 100)}%` }}
          className="h-full bg-emerald-600"
        />
      </View>

      <View className="flex-row flex-wrap items-center justify-between gap-2">
        <Text
          className="text-xs text-neutral-700 dark:text-neutral-300"
          style={{ fontVariant: ["tabular-nums"] }}
        >
          {t("handCalibration.calibration.cornersCaptured", {
            count: capturedCorners,
          })}
        </Text>
        <Text className="text-xs text-neutral-600 dark:text-neutral-400">
          {t(
            `handCalibration.calibration.cancelReasons.${touchState.cancelReason}`,
            {
              ms:
                touchState.cancelReason === "cooldown_active"
                  ? INTERACTION_DEFAULTS.cooldownMs
                  : INTERACTION_DEFAULTS.dwellMs,
            },
          )}
        </Text>
      </View>

      {touchState.edgeBowFlag ? (
        <View className="flex-row items-center gap-2">
          <Ionicons
            name="warning-outline"
            size={16}
            color={isDark ? "#fbbf24" : "#b45309"}
          />
          <Text className="text-xs font-medium text-amber-700 dark:text-amber-400">
            {t("handCalibration.calibration.edgeBowFlagged")}
          </Text>
        </View>
      ) : null}

      <View className="flex-row gap-2">
        <Pressable
          accessibilityRole="button"
          onPress={ctrl.onSwitchToTemplate}
          className="min-h-[44px] flex-1 items-center justify-center rounded-xl border border-emerald-600 px-3"
        >
          <Text className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
            {t("handCalibration.calibration.switchToTemplate")}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={ctrl.resetTouch}
          className="min-h-[44px] items-center justify-center rounded-xl border border-neutral-300 px-4 dark:border-neutral-700"
        >
          <Text className="text-xs font-medium text-neutral-700 dark:text-neutral-300">
            {t("handCalibration.calibration.resetTouch")}
          </Text>
        </Pressable>
      </View>

      {estimatedFromTouch ? (
        <Pressable
          accessibilityRole="button"
          onPress={() =>
            ctrl.onApplyTouchCalibration(
              estimatedFromTouch.pxPerMmX,
              estimatedFromTouch.pxPerMmY,
              touchState.edgeBowFlag,
            )
          }
          className="min-h-[48px] items-center justify-center rounded-xl bg-emerald-600 px-4"
        >
          <Text className="text-sm font-semibold text-white">
            {t("handCalibration.calibration.applyTouchResult")}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
};

export const CardTemplateSizeControls: React.FC<{
  ctrl: CardCalibrationController;
}> = ({ ctrl }) => {
  const { t } = useTranslation();
  const { frame, isRtl, isDark, canUndo, onRotate90, onUndo } = ctrl;

  return (
    <View className="gap-3">
      <SmoothRangeSlider
        value={frame.card.currentWidthMm}
        min={frame.card.minWidthMm}
        max={frame.card.maxWidthMm}
        step={INTERACTION_DEFAULTS.cardFineStepMm}
        isRtl={isRtl}
        label={t("handCalibration.flow.cardSizeSliderLabel")}
        formatValue={(val) =>
          t("handCalibration.measurement.mmValue", {
            val: val.toFixed(1),
          })
        }
        accessibilityLabel={t("handCalibration.flow.cardSizeSliderA11y")}
        minusAccessibilityLabel={t("handCalibration.calibration.fineMinus")}
        plusAccessibilityLabel={t("handCalibration.calibration.finePlus")}
        onDragStart={ctrl.onGestureStart}
        onDragEnd={ctrl.onGestureEnd}
        onChange={ctrl.handleSliderChange}
      />

      <Text className="text-center text-[11px] text-neutral-500 dark:text-neutral-400">
        {t("handCalibration.flow.cardGestureHint")}
      </Text>

      <View className="flex-row items-center gap-2">
        <Pressable
          accessibilityRole="button"
          onPress={onRotate90}
          className="min-h-[44px] flex-1 flex-row items-center justify-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-3 dark:border-neutral-700 dark:bg-neutral-900"
        >
          <Ionicons
            name="refresh-outline"
            size={16}
            color={isDark ? "#e5e5e5" : "#262626"}
          />
          <Text className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">
            {t("handCalibration.calibration.rotate90")}
          </Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          disabled={!canUndo}
          onPress={onUndo}
          className={`min-h-[44px] flex-row items-center justify-center gap-1.5 rounded-xl border px-4 ${
            canUndo
              ? "border-neutral-300 bg-white dark:border-neutral-700 dark:bg-neutral-900"
              : "border-neutral-200 opacity-40 dark:border-neutral-800"
          }`}
        >
          <Ionicons
            name="arrow-undo-outline"
            size={16}
            color={isDark ? "#e5e5e5" : "#262626"}
          />
          <Text className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">
            {t("handCalibration.measurement.undo")}
          </Text>
        </Pressable>
      </View>
    </View>
  );
};

export const CardAdvancedOptionsPanel: React.FC<{
  ctrl: CardCalibrationController;
}> = ({ ctrl }) => {
  const { t } = useTranslation();
  const {
    showMoreOptions,
    setShowMoreOptions,
    screen,
    aspectLock,
    setAspectLock,
    isDark,
    onSelectMethod,
    onTogglePivotLock,
  } = ctrl;

  return (
    <View className="border-t border-neutral-200 pt-2 dark:border-neutral-800">
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: showMoreOptions }}
        onPress={() => setShowMoreOptions((prev) => !prev)}
        className="min-h-[44px] flex-row items-center justify-between px-1"
      >
        <Text className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
          {t("handCalibration.flow.moreCalibrationOptions")}
        </Text>
        <Ionicons
          name={showMoreOptions ? "chevron-up" : "chevron-down"}
          size={18}
          color={isDark ? "#a3a3a3" : "#525252"}
        />
      </Pressable>

      {showMoreOptions ? (
        <View className="gap-3 pt-2">
          <View className="flex-row flex-wrap gap-2">
            {CARD_METHOD_OPTIONS.map((method) => {
              const active = screen.method === method;
              return (
                <Pressable
                  key={method}
                  accessibilityRole="button"
                  onPress={() => onSelectMethod(method)}
                  className={`min-h-[44px] min-w-[46%] flex-1 items-center justify-center rounded-xl border px-3 ${
                    active
                      ? "border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40"
                      : "border-neutral-300 dark:border-neutral-700"
                  }`}
                >
                  <Text
                    numberOfLines={1}
                    className={`text-xs font-semibold ${
                      active
                        ? "text-emerald-700 dark:text-emerald-300"
                        : "text-neutral-700 dark:text-neutral-300"
                    }`}
                  >
                    {t(`handCalibration.methods.${method}`)}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View className="flex-row gap-2">
            <Pressable
              accessibilityRole="button"
              onPress={() => setAspectLock((prev) => !prev)}
              className={`min-h-[44px] flex-1 items-center justify-center rounded-xl border px-3 ${
                aspectLock
                  ? "border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40"
                  : "border-neutral-300 dark:border-neutral-700"
              }`}
            >
              <Text
                className={`text-xs font-semibold ${
                  aspectLock
                    ? "text-emerald-700 dark:text-emerald-300"
                    : "text-neutral-700 dark:text-neutral-300"
                }`}
              >
                {t("handCalibration.calibration.aspectLock")}
              </Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              onPress={onTogglePivotLock}
              className={`min-h-[44px] flex-1 items-center justify-center rounded-xl border px-3 ${
                screen.pivotLock
                  ? "border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40"
                  : "border-neutral-300 dark:border-neutral-700"
              }`}
            >
              <Text
                className={`text-xs font-semibold ${
                  screen.pivotLock
                    ? "text-emerald-700 dark:text-emerald-300"
                    : "text-neutral-700 dark:text-neutral-300"
                }`}
              >
                {t("handCalibration.calibration.pivotLock")}
              </Text>
            </Pressable>
          </View>

          <View className="gap-1 rounded-xl bg-neutral-50 p-3 dark:bg-neutral-900/70">
            <View className="flex-row flex-wrap items-center gap-x-2 gap-y-1">
              <Text
                className="text-[11px] text-neutral-600 dark:text-neutral-400"
                style={{ fontVariant: ["tabular-nums"] }}
              >
                {t("handCalibration.calibration.browserZoomLabel", {
                  zoom: screen.browserZoom.toFixed(2),
                })}
              </Text>
              <Text className="text-[11px] text-neutral-400">
                {t("handCalibration.common.separator")}
              </Text>
              <Text
                className="text-[11px] text-neutral-600 dark:text-neutral-400"
                style={{ fontVariant: ["tabular-nums"] }}
              >
                {t("handCalibration.calibration.cardScaleLabel", {
                  scale: screen.cardScale.toFixed(2),
                })}
              </Text>
            </View>
            <View className="flex-row flex-wrap items-center gap-x-2 gap-y-1">
              <Text
                className="text-[11px] text-neutral-500 dark:text-neutral-400"
                style={{ fontVariant: ["tabular-nums"] }}
              >
                {t("handCalibration.calibration.toleranceLabel", {
                  mm: screen.cardFitToleranceMm.toFixed(2),
                })}
              </Text>
              <Text className="text-[11px] text-neutral-400">
                {t("handCalibration.common.separator")}
              </Text>
              <Text
                className="text-[11px] text-neutral-500 dark:text-neutral-400"
                style={{ fontVariant: ["tabular-nums"] }}
              >
                {t("handCalibration.calibration.generationLabel", {
                  gen: screen.generationId,
                })}
              </Text>
            </View>
            <Text className="text-[11px] text-neutral-500 dark:text-neutral-400">
              {t("handCalibration.calibration.zoomSeparatedNote")}
            </Text>
          </View>
        </View>
      ) : null}
    </View>
  );
};
