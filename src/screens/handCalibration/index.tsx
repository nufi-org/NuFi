import React, { useRef, type ComponentRef } from "react";
import {
  Pressable,
  ScrollView,
  Text,
  View,
  type ScrollViewInstance,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { useColorScheme } from "nativewind";
import {
  FocusHighlight,
  FocusHighlightProvider,
} from "@/src/components/FocusHighlight";
import { CardCalibrationStage } from "./CardCalibrationStage";
import { DiagnosticsPanel } from "./DiagnosticsPanel";
import { HandMeasurementStage } from "./HandMeasurementStage";
import { ProfileAndShadowPanel } from "./ProfileAndShadowPanel";
import { CalibrationReviewStep } from "./SummaryRow";
import {
  GUIDED_STEPS,
  MEASUREMENT_STEPS,
  useHandCalibrationController,
} from "./useHandCalibrationController";

import type { TFunction } from "i18next";

type CalibrationController = ReturnType<typeof useHandCalibrationController>;

const CalibrationHeaderBar: React.FC<{
  c: CalibrationController;
  backIcon: "chevron-forward" | "chevron-back";
  iconColor: string;
  t: TFunction;
}> = ({ c, backIcon, iconColor, t }) => (
  <View className="flex-row items-center justify-between border-b border-neutral-200 px-3 py-2 dark:border-neutral-800">
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        c.showSettings
          ? t("handCalibration.flow.closeSettings")
          : t("handCalibration.common.back")
      }
      onPress={c.handleBackPress}
      className="min-h-[44px] min-w-[44px] items-center justify-center rounded-xl"
    >
      <Ionicons
        name={c.showSettings ? "close" : backIcon}
        size={22}
        color={iconColor}
      />
    </Pressable>

    <View className="flex-1 items-center px-2">
      <Text
        numberOfLines={1}
        className="text-base font-semibold text-neutral-900 dark:text-neutral-100"
      >
        {c.showSettings
          ? t("handCalibration.flow.settingsTitle")
          : t("handCalibration.screenTitle")}
      </Text>
      {!c.showSettings ? (
        <Text
          numberOfLines={1}
          className="text-[11px] text-neutral-500 dark:text-neutral-400"
        >
          {t(`handCalibration.states.${c.session.state}`)}
        </Text>
      ) : null}
    </View>

    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("handCalibration.flow.openSettings")}
      onPress={c.handleToggleSettings}
      className={`min-h-[44px] min-w-[44px] items-center justify-center rounded-xl ${
        c.showSettings ? "bg-neutral-100 dark:bg-neutral-900" : ""
      }`}
    >
      <Ionicons name="options-outline" size={21} color={iconColor} />
    </Pressable>
  </View>
);

const CalibrationSettingsPane: React.FC<{
  c: CalibrationController;
  t: TFunction;
}> = ({ c, t }) => (
  <View className="gap-4">
    <View className="flex-row gap-1 rounded-xl bg-neutral-100 p-1 dark:bg-neutral-900">
      {(["profile", "diagnostics"] as const).map((tab) => {
        const active = c.settingsTab === tab;
        return (
          <Pressable
            key={tab}
            accessibilityRole="button"
            onPress={() => c.handleSelectSettingsTab(tab)}
            className={`min-h-[44px] flex-1 items-center justify-center rounded-lg px-2 ${
              active ? "bg-white dark:bg-neutral-800" : ""
            }`}
          >
            <Text
              className={`text-xs font-semibold ${
                active
                  ? "text-emerald-700 dark:text-emerald-400"
                  : "text-neutral-600 dark:text-neutral-400"
              }`}
            >
              {t(`handCalibration.tabs.${tab}`)}
            </Text>
          </Pressable>
        );
      })}
    </View>

    {c.settingsTab === "profile" ? (
      <ProfileAndShadowPanel
        session={c.sessionWithInsets}
        baselineSession={c.baselineSession}
        storageTier={c.storageTier}
        onUpdateLabel={c.handleUpdateLabel}
        onChangeDominantHand={c.handleChangeDominantHand}
        onToggleSecondaryHand={c.handleToggleSecondaryHand}
        onToggleManualLock={c.handleToggleManualLock}
        onAdjustBiasFactor={c.handleAdjustBiasFactor}
        onResetProfile={c.handleResetProfile}
        onImportProfile={c.handleImportProfile}
        onDeleteProfile={c.handleDeleteProfile}
      />
    ) : (
      <DiagnosticsPanel
        items={c.diagnostics}
        onRun={c.handleRunDiagnostics}
      />
    )}
  </View>
);

const CalibrationStepProgress: React.FC<{
  c: CalibrationController;
  t: TFunction;
}> = ({ c, t }) => (
  <View className="gap-1.5">
    <View className="flex-row items-center gap-1.5">
      {GUIDED_STEPS.map((s, idx) => {
        const active = idx === c.currentStepIndex;
        const done = idx < c.currentStepIndex;
        return (
          <Pressable
            key={s}
            accessibilityRole="button"
            accessibilityLabel={t(`handCalibration.flow.steps.${s}`)}
            onPress={() => c.setStep(s)}
            className="min-h-[28px] flex-1 justify-center"
          >
            <View
              className={`h-2 w-full rounded-full ${
                active
                  ? "bg-emerald-600"
                  : done
                    ? "bg-emerald-400 dark:bg-emerald-700"
                    : "bg-neutral-200 dark:bg-neutral-800"
              }`}
            />
          </Pressable>
        );
      })}
    </View>
    <View className="flex-row items-center justify-between px-0.5">
      <Text className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
        {t(`handCalibration.flow.steps.${c.step}`)}
      </Text>
      <Text
        className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400"
        style={{ fontVariant: ["tabular-nums"] }}
      >
        {t("handCalibration.flow.stepCounter", {
          current: c.currentStepIndex + 1,
          total: GUIDED_STEPS.length,
        })}
      </Text>
    </View>
  </View>
);

const CalibrationGuidedBody: React.FC<{
  c: CalibrationController;
  isDark: boolean;
  t: TFunction;
}> = ({ c, isDark, t }) => {
  const isMeasurementStep = MEASUREMENT_STEPS.has(c.step);
  return (
    <>
      <CalibrationStepProgress c={c} t={t} />

      {c.feedbackKey ? (
        <View className="flex-row items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 dark:border-emerald-800/50 dark:bg-emerald-950/30">
          <Ionicons
            name="checkmark-circle-outline"
            size={18}
            color={isDark ? "#34d399" : "#059669"}
          />
          <Text className="flex-1 text-xs font-medium text-emerald-800 dark:text-emerald-300">
            {t(c.feedbackKey)}
          </Text>
        </View>
      ) : null}

      <FocusHighlight id="hand-portion-stage" borderRadius={16}>
        {c.step === "screen" ? (
          <CardCalibrationStage
            session={c.sessionWithInsets}
            splitMode={c.splitMode}
            canUndo={c.canUndo}
            onUndo={c.handleUndo}
            onSelectMethod={c.handleSelectMethod}
            onTogglePivotLock={c.handleTogglePivotLock}
            onRotate90={c.handleRotate90}
            onTuneCardMm={c.handleTuneCardMm}
            onGestureStart={c.handleGestureStart}
            onGestureEnd={c.handleGestureEnd}
            onSwitchToTemplate={c.handleSwitchToTemplate}
            onApplyTouchCalibration={c.handleApplyTouchCalibration}
          />
        ) : null}

        {isMeasurementStep ? (
          <HandMeasurementStage
            session={c.session}
            splitMode={c.splitMode}
            shapeKind={c.step as "hand" | "palm" | "fist" | "thumb"}
            canUndo={c.canUndo}
            onUndo={c.handleUndo}
            onApplySilhouetteScale={c.handleApplySilhouetteScale}
            onApplyShapeScale={c.handleApplyShapeScale}
            onGestureStart={c.handleGestureStart}
            onGestureEnd={c.handleGestureEnd}
            onQuickToggleHand={c.handleChangeDominantHand}
            onUpdatePalmMm={c.handleUpdatePalmMm}
            onUpdateFistMm={c.handleUpdateFistMm}
            onUpdateThumbLengthMm={c.handleUpdateThumbLengthMm}
          />
        ) : null}
      </FocusHighlight>

      {c.step === "review" ? (
        <CalibrationReviewStep
          session={c.session}
          needsRecheck={c.needsRecheck}
          isDark={isDark}
          onOpenAdvancedProfile={() => {
            c.setSettingsTab("profile");
            c.setShowSettings(true);
          }}
          t={t}
        />
      ) : null}
    </>
  );
};

const CalibrationFooterBar: React.FC<{
  c: CalibrationController;
  backIcon: "chevron-forward" | "chevron-back";
  nextArrowIcon: "arrow-back" | "arrow-forward";
  iconColor: string;
  t: TFunction;
}> = ({ c, backIcon, nextArrowIcon, iconColor, t }) => {
  if (c.showSettings) return null;
  return (
    <View
      style={{ paddingBottom: Math.max(12, c.insets.bottom + 8) }}
      className="border-t border-neutral-200 bg-white px-4 pt-3 dark:border-neutral-800 dark:bg-black"
    >
      <View className="flex-row gap-2">
        {c.currentStepIndex > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("handCalibration.common.back")}
            onPress={() => c.setStep(GUIDED_STEPS[c.currentStepIndex - 1])}
            className="min-h-[50px] min-w-[50px] items-center justify-center rounded-xl border border-neutral-300 dark:border-neutral-700"
          >
            <Ionicons name={backIcon} size={20} color={iconColor} />
          </Pressable>
        ) : null}

        <Pressable
          accessibilityRole="button"
          onPress={c.handlePrimaryCta}
          className="min-h-[50px] flex-1 flex-row items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5"
        >
          <Text className="text-sm font-semibold text-white">
            {c.primaryCtaLabel}
          </Text>
          <Ionicons
            name={c.step !== "review" ? nextArrowIcon : "checkmark"}
            size={18}
            color="#ffffff"
          />
        </Pressable>
      </View>
    </View>
  );
};

export const HandCalibrationScreen: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { colorScheme } = useColorScheme();
  const scrollViewRef = useRef<ScrollViewInstance | null>(null);
  const contentRef = useRef<ComponentRef<typeof View> | null>(null);
  const isRtl = i18n.dir() === "rtl";
  const isDark = colorScheme === "dark";
  const c = useHandCalibrationController(t);

  const backIcon = isRtl ? "chevron-forward" : "chevron-back";
  const nextArrowIcon = isRtl ? "arrow-back" : "arrow-forward";
  const iconColor = isDark ? "#f5f5f5" : "#171717";

  return (
    <SafeAreaView
      edges={["top", "bottom"]}
      className="flex-1 bg-white dark:bg-black"
    >
      <CalibrationHeaderBar
        c={c}
        backIcon={backIcon}
        iconColor={iconColor}
        t={t}
      />

      <ScrollView
        ref={scrollViewRef}
        contentContainerStyle={{
          paddingHorizontal: c.splitMode ? 8 : 12,
          paddingTop: 12,
          paddingBottom: c.showSettings
            ? Math.max(28, c.insets.bottom + 20)
            : 20,
        }}
        keyboardShouldPersistTaps="handled"
      >
        <FocusHighlightProvider
          scrollViewRef={scrollViewRef}
          contentRef={contentRef}
          targetId={c.resolvedFocusSection ?? null}
          targetNonce={c.resolvedFocusNonce}
        >
          <View ref={contentRef} collapsable={false} style={{ gap: 14 }}>
            {c.showSettings ? (
              <CalibrationSettingsPane c={c} t={t} />
            ) : (
              <CalibrationGuidedBody c={c} isDark={isDark} t={t} />
            )}
          </View>
        </FocusHighlightProvider>
      </ScrollView>

      <CalibrationFooterBar
        c={c}
        backIcon={backIcon}
        nextArrowIcon={nextArrowIcon}
        iconColor={iconColor}
        t={t}
      />
    </SafeAreaView>
  );
};

export default HandCalibrationScreen;
