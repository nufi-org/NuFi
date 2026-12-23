import React, { useMemo, useRef, useState, type ComponentRef } from "react";
import {
  Animated,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useColorScheme } from "nativewind";
import { useTranslation } from "react-i18next";
import { ConsumedAtChip } from "@/src/components/ConsumedAtChip";
import { FocusHighlight } from "@/src/components/FocusHighlight";
import { useProportionalScale } from "@/src/utils/scaling";
import { VesselCustomizeStudio } from "./VesselCustomizeStudio";
import {
  WaterOverflowOverlay,
  WaterVesselGlyph,
} from "./WaterVesselGlyph";
import { useWaterLoggingDraft } from "./useWaterLoggingDraft";
import {
  computeDragVolumeMl,
  formatVolumeLabel,
  formatVolumeNumber,
  getMaxPresetCapacityMl,
  getScaleTicks,
  getVesselById,
  type WaterDisplayUnit,
  type WaterVesselPreset,
} from "./waterLoggingLogic";

export interface AddWaterSubmitPayload {
  amount: number;
  vesselId: string;
}

export interface AddWaterViewProps {
  isWeb?: boolean;
  onSave: (payload: AddWaterSubmitPayload) => void;
  onCancel?: () => void;
}

const WATER_DROP_ICON = require("@/src/assets/icons/water_drop.png");

export const AddWaterView: React.FC<AddWaterViewProps> = ({
  isWeb = false,
  onSave,
}) => {
  const { t, i18n } = useTranslation();
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const isRTL = i18n.dir() === "rtl";
  const { responsiveSize } = useProportionalScale();

  const draft = useWaterLoggingDraft({ isRTL });
  const {
    vessels,
    orderedLayout,
    heroVessel,
    heroShape,
    pinnedVesselId,
    heroSelectionSource,
    unit,
    volumeMl,
    fillRatio,
    manualInputText,
    validationError,
    autoSwap,
    boundaryState,
    isOverflowActive,
    cooldownActive,
    cooldownRemainingMs,
    canSave,
    restoreFeedbackVisible,
    getVesselShape,
    setUnit,
    selectSideVessel,
    createCustomVessel,
    updateCustomVessel,
    deleteCustomVessel,
    togglePinPreferredVessel,
    handleManualInputChange,
    handleDragVolumeMl,
    fillHeroCup,
    revertAutoSwap,
    undoOrCancelRestore,
    dismissRestoreFeedback,
    markLogSucceeded,
  } = draft;

  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [isWebDragging, setIsWebDragging] = useState(false);
  const [isDraggingHero, setIsDraggingHero] = useState(false);

  const heroBoxHeightRef = useRef<number>(210);
  const lastDragMlRef = useRef<number>(0);
  const webHeroRef = useRef<ComponentRef<typeof View> | null>(null);
  const gestureStartRef = useRef<{ x: number; y: number } | null>(null);
  const [bounceAnim] = useState(() => new Animated.Value(1));

  const getVesselLabel = (vessel: WaterVesselPreset): string =>
    vessel.isCustom && vessel.customName
      ? vessel.customName
      : vessel.isCustom
        ? t("home.addWater.customize.defaultCustomName", {
            template: t(vessel.labelKey),
          })
        : t(vessel.labelKey);

  const unitLabel = t(`home.addWater.units.${unit}`);
  const heroLabel = getVesselLabel(heroVessel);
  const isHeroPinned = pinnedVesselId === heroVessel.id;

  const scaleTicks = useMemo(
    () => getScaleTicks(heroVessel.capacityMl, unit, unitLabel, isRTL),
    [heroVessel.capacityMl, isRTL, unit, unitLabel],
  );

  const maxPresetMl = useMemo(() => getMaxPresetCapacityMl(vessels), [vessels]);

  const triggerBounce = () => {
    const nativeDriver = Platform.OS !== "web";
    Animated.sequence([
      Animated.spring(bounceAnim, {
        toValue: 1.06,
        useNativeDriver: nativeDriver,
        speed: 24,
        bounciness: 10,
      }),
      Animated.spring(bounceAnim, {
        toValue: 1,
        useNativeDriver: nativeDriver,
        speed: 20,
        bounciness: 6,
      }),
    ]).start();
  };

  const applyDragRatio = (dragRatio: number) => {
    const nextMl = computeDragVolumeMl({
      dragRatio,
      activeCapacityMl: heroVessel.capacityMl,
      maxAllowedMl: maxPresetMl,
    });
    const isStrongDownDrag =
      lastDragMlRef.current - nextMl >=
      Math.max(40, Math.round(heroVessel.capacityMl * 0.2));
    lastDragMlRef.current = nextMl;
    handleDragVolumeMl(nextMl, { isStrongDownDrag });
  };

  const handleNativeDragEvent = (locationY: number) => {
    const height = Math.max(1, heroBoxHeightRef.current);
    applyDragRatio(1 - locationY / height);
  };

  const handleWebDragClientY = (clientY: number) => {
    const node = webHeroRef.current as unknown as HTMLElement | null;
    if (!node || typeof node.getBoundingClientRect !== "function") return;
    const rect = node.getBoundingClientRect();
    if (rect.height <= 0) return;
    const ratio = 1 - (clientY - rect.top) / rect.height;
    applyDragRatio(ratio);
  };

  const handleOpenCustomize = () => {
    setCustomizeOpen(true);
  };

  const handleSavePress = () => {
    if (!canSave) return;
    markLogSucceeded(heroVessel.id, volumeMl);
    onSave({ amount: volumeMl, vesselId: heroVessel.id });
  };

  // Balanced proportions so hero + ruler + input + ALL vessels fit 390x844 without scrolling
  const heroGlyphSize = responsiveSize(134, { min: 116, max: 172 });
  const sideGlyphSize = responsiveSize(28, { min: 24, max: 34 });
  const actionMinHeight = responsiveSize(46, { min: 44, max: 52 });
  const cooldownSecondsDisplay = (cooldownRemainingMs / 1000).toFixed(1);

  const autoSwapReasonText = useMemo(() => {
    if (!autoSwap) return "";
    if (autoSwap.reason === "drag_up") return t("home.addWater.autoSwap.dragUp");
    if (autoSwap.reason === "drag_down") {
      return t("home.addWater.autoSwap.dragDown");
    }
    return t("home.addWater.autoSwap.manual");
  }, [autoSwap, t]);

  const previousVesselLabel = useMemo(() => {
    if (!autoSwap) return "";
    const prev = getVesselById(vessels, autoSwap.fromVesselId);
    return prev.isCustom && prev.customName
      ? prev.customName
      : t(prev.labelKey);
  }, [autoSwap, t, vessels]);

  const formattedCurrentAmount = formatVolumeLabel(volumeMl, unit, unitLabel, isRTL);
  const fillPercent = Math.round(fillRatio * 100);

  const startBadgeConfig = useMemo(() => {
    if (heroSelectionSource === "pinned") {
      return {
        testID: "add-water-pinned-badge",
        icon: "pin" as const,
        text: t("home.addWater.labels.pinnedBadge"),
        a11y: t("home.addWater.labels.pinnedStartA11y", { vessel: heroLabel }),
      };
    }
    if (heroSelectionSource === "frequent") {
      return {
        testID: "add-water-frequent-badge",
        icon: "trending-up-outline" as const,
        text: t("home.addWater.labels.frequentStartBadge"),
        a11y: t("home.addWater.labels.frequentStartA11y", { vessel: heroLabel }),
      };
    }
    if (heroSelectionSource === "session") {
      return {
        testID: "add-water-session-badge",
        icon: "time-outline" as const,
        text: t("home.addWater.labels.sessionStartBadge"),
        a11y: t("home.addWater.labels.sessionStartA11y", { vessel: heroLabel }),
      };
    }
    return null;
  }, [heroLabel, heroSelectionSource, t]);

  const renderSideCup = (vessel: WaterVesselPreset) => {
    const capText = formatVolumeLabel(vessel.capacityMl, unit, unitLabel, isRTL);
    const vesselName = getVesselLabel(vessel);
    const isPinned = pinnedVesselId === vessel.id;
    return (
      <Pressable
        key={vessel.id}
        testID={`add-water-side-cup-${vessel.id}`}
        accessibilityRole="button"
        accessibilityLabel={t("home.addWater.labels.sideCupA11y", {
          vessel: vesselName,
          capacity: capText,
        })}
        onPress={() => {
          selectSideVessel(vessel.id);
          triggerBounce();
        }}
        className={`relative items-center justify-center rounded-2xl px-1.5 py-1.5 active:scale-95 ${
          isPinned
            ? "bg-sky-100/90 dark:bg-sky-950/70"
            : vessel.isCustom
              ? "bg-indigo-50/85 dark:bg-indigo-950/40"
              : "bg-slate-100/80 dark:bg-zinc-900"
        }`}
        style={{ width: responsiveSize(78, { min: 72, max: 86 }) }}
      >
        {vessel.isCustom ? (
          <View
            testID={`add-water-custom-dot-${vessel.id}`}
            className="absolute end-1.5 top-1.5 h-2 w-2 rounded-full bg-indigo-500"
          />
        ) : null}
        <WaterVesselGlyph
          idSuffix={vessel.id}
          silhouette={vessel.silhouette}
          shape={getVesselShape(vessel.id)}
          fillRatio={0.34}
          size={sideGlyphSize}
          isDark={isDark}
          isRTL={isRTL}
        />
        <Text
          numberOfLines={1}
          className="mt-0.5 text-[10px] font-semibold text-slate-700 dark:text-slate-200"
        >
          {vesselName}
        </Text>
        <Text
          style={{ fontVariant: ["tabular-nums"] }}
          className="text-[10px] font-bold text-sky-700 dark:text-sky-300"
        >
          {capText}
        </Text>
      </Pressable>
    );
  };



  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      style={{ direction: isRTL ? "rtl" : "ltr" }}
      className="relative flex-1 bg-white dark:bg-zinc-950"
    >
      {/* Extreme >2500 ml full-screen translucent water Easter egg overlay */}
      <WaterOverflowOverlay visible={isOverflowActive} isDark={isDark} />

      <ScrollView
        scrollEnabled={!isDraggingHero}
        contentContainerStyle={{ paddingBottom: 16, flexGrow: 1 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        className="z-10 flex-1 px-4 pt-1"
      >
        {/* Minimal top bar: Time Picker (preserved intact) + Calm Unit Pill */}
        <View className="z-20 flex-row items-center justify-between gap-2 pb-2">
          <View className="flex-row items-center gap-2">
            <Image
              source={WATER_DROP_ICON}
              style={{ width: 18, height: 18 }}
              resizeMode="contain"
              accessibilityElementsHidden
              importantForAccessibility="no"
            />
            <ConsumedAtChip testID="add-water-consumed-at-chip" />
          </View>

          <View
            accessibilityRole="radiogroup"
            accessibilityLabel={t("home.addWater.units.toggleA11y")}
            className="flex-row rounded-full bg-slate-100 p-0.5 dark:bg-zinc-900"
          >
            {(["ml", "oz"] as WaterDisplayUnit[]).map((candidate) => {
              const selected = unit === candidate;
              return (
                <Pressable
                  key={candidate}
                  testID={`add-water-unit-${candidate}`}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                  onPress={() => setUnit(candidate)}
                  className={`rounded-full px-3 py-1.5 ${
                    selected
                      ? "bg-sky-600 dark:bg-sky-500"
                      : "bg-transparent"
                  }`}
                >
                  <Text
                    className={`text-xs font-bold ${
                      selected
                        ? "text-white"
                        : "text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    {t(`home.addWater.units.${candidate}`)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Restore micro-feedback banner (draft-only restore confirmation) */}
        {restoreFeedbackVisible ? (
          <Pressable
            testID="add-water-restore-feedback"
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            accessibilityLabel={t("home.addWater.feedback.draftRestoredA11y")}
            onPress={dismissRestoreFeedback}
            className="mb-2 flex-row items-center gap-2 rounded-2xl bg-emerald-50 px-3.5 py-2.5 dark:bg-emerald-950/80"
          >
            <Ionicons
              name="checkmark-circle"
              size={18}
              color={isDark ? "#34d399" : "#059669"}
            />
            <Text className="flex-1 text-xs font-semibold text-emerald-900 dark:text-emerald-200">
              {t("home.addWater.feedback.draftRestored")}
            </Text>
            <Ionicons
              name="close"
              size={16}
              color={isDark ? "#6ee7b7" : "#047857"}
            />
          </Pressable>
        ) : null}

        {/* Extreme overflow warning (> 2500 ml single-entry Easter egg) */}
        {isOverflowActive ? (
          <View
            testID="add-water-overflow-warning"
            accessibilityRole="alert"
            accessibilityLiveRegion="assertive"
            className="my-4 rounded-3xl border border-red-300 bg-white/95 p-5 dark:border-red-500/60 dark:bg-zinc-950/95"
          >
            <View className="flex-row items-center gap-2.5">
              <Ionicons
                name="warning"
                size={22}
                color={isDark ? "#f87171" : "#dc2626"}
              />
              <Text className="flex-1 text-base font-extrabold text-red-700 dark:text-red-300">
                {t("home.addWater.warnings.overflowTitle", {
                  amount: formattedCurrentAmount,
                })}
              </Text>
            </View>
            <Text className="mt-2.5 text-sm leading-5 text-slate-800 dark:text-slate-200">
              {t("home.addWater.warnings.overflowBody")}
            </Text>
            <Text className="mt-2 text-xs font-semibold text-sky-800 dark:text-sky-300">
              {t("home.addWater.warnings.overflowDailyNote")}
            </Text>
            {cooldownActive ? (
              <Text
                testID="add-water-cooldown-label"
                style={{ fontVariant: ["tabular-nums"] }}
                className="mt-3 text-sm font-bold text-red-700 dark:text-red-300"
              >
                {t("home.addWater.warnings.overflowCooldownNote", {
                  seconds: cooldownSecondsDisplay,
                })}
              </Text>
            ) : null}
          </View>
        ) : null}

        {/* Hero-first serene centerpiece — hidden from view & a11y tree during >2500 ml overflow */}
        {!isOverflowActive ? (
          <View testID="add-water-cups-stage" className="items-center pt-1">
            {/* Quiet vessel meta + pin & customize controls */}
            <View className="w-full flex-row items-center justify-between gap-2 pb-1">
              <View className="flex-row items-center gap-2">
                <Text className="text-base font-extrabold text-slate-900 dark:text-white">
                  {heroLabel}
                </Text>
                {startBadgeConfig ? (
                  <View
                    testID={startBadgeConfig.testID}
                    accessible
                    accessibilityLabel={startBadgeConfig.a11y}
                    className="flex-row items-center gap-1 rounded-full bg-sky-100/90 px-2 py-0.5 dark:bg-sky-950"
                  >
                    <Ionicons
                      name={startBadgeConfig.icon}
                      size={11}
                      color={isDark ? "#7dd3fc" : "#0369a1"}
                    />
                    <Text className="text-[10px] font-bold text-sky-800 dark:text-sky-200">
                      {startBadgeConfig.text}
                    </Text>
                  </View>
                ) : null}
              </View>

              <View className="flex-row items-center gap-1.5">
                <Pressable
                  testID="add-water-pin-preferred-btn"
                  accessibilityRole="button"
                  accessibilityState={{ selected: isHeroPinned }}
                  accessibilityLabel={
                    isHeroPinned
                      ? t("home.addWater.customize.unpinA11y", { vessel: heroLabel })
                      : t("home.addWater.customize.pinA11y", { vessel: heroLabel })
                  }
                  onPress={() => togglePinPreferredVessel(heroVessel.id)}
                  className={`h-8 w-8 items-center justify-center rounded-full active:opacity-80 ${
                    isHeroPinned
                      ? "bg-sky-600"
                      : "bg-slate-100 dark:bg-zinc-900"
                  }`}
                >
                  <Ionicons
                    name={isHeroPinned ? "pin" : "pin-outline"}
                    size={15}
                    color={isHeroPinned ? "#ffffff" : isDark ? "#7dd3fc" : "#0369a1"}
                  />
                </Pressable>

                <Pressable
                  testID="add-water-customize-toggle-btn"
                  accessibilityRole="button"
                  accessibilityState={{ expanded: customizeOpen }}
                  accessibilityLabel={t("home.addWater.customize.toggleA11y")}
                  onPress={handleOpenCustomize}
                  className={`flex-row items-center gap-1 rounded-full px-3 py-1.5 active:opacity-80 ${
                    customizeOpen
                      ? "bg-sky-600 dark:bg-sky-500"
                      : "bg-slate-100 dark:bg-zinc-900"
                  }`}
                >
                  <Ionicons
                    name="options-outline"
                    size={14}
                    color={customizeOpen ? "#ffffff" : isDark ? "#7dd3fc" : "#0369a1"}
                  />
                  <Text
                    className={`text-[11px] font-bold ${
                      customizeOpen
                        ? "text-white"
                        : "text-slate-700 dark:text-slate-200"
                    }`}
                  >
                    {t("home.addWater.customize.toggle")}
                  </Text>
                </Pressable>
              </View>
            </View>

            {/* Luminous aura + giant interactive hero vessel */}
            <Animated.View
              testID="add-water-hero-cup"
              accessible={false}
              style={{ transform: [{ scale: bounceAnim }] }}
              className="mt-1 w-full items-center"
            >
              <View
                ref={webHeroRef}
                testID="add-water-hero-drag-surface"
                accessibilityLabel={t("home.addWater.labels.heroA11y", {
                  vessel: heroLabel,
                  amount: formattedCurrentAmount,
                  capacity: formatVolumeLabel(
                    heroVessel.capacityMl,
                    unit,
                    unitLabel,
                    isRTL,
                  ),
                })}
                onLayout={(event) => {
                  const h = event.nativeEvent.layout.height;
                  if (h > 0) heroBoxHeightRef.current = h;
                }}
                onStartShouldSetResponder={() => !isOverflowActive}
                onMoveShouldSetResponder={(event) => {
                  if (isOverflowActive) return false;
                  if (isWeb) return true;
                  const { pageX, pageY } = event.nativeEvent;
                  if (!gestureStartRef.current) {
                    gestureStartRef.current = { x: pageX, y: pageY };
                    return false;
                  }
                  const dy = Math.abs(pageY - gestureStartRef.current.y);
                  const dx = Math.abs(pageX - gestureStartRef.current.x);
                  return dy > dx && dy > 4;
                }}
                onResponderGrant={(event) => {
                  const nativeEvent = event.nativeEvent as unknown as {
                    clientY?: number;
                    pageY?: number;
                    pageX?: number;
                    locationY?: number;
                  };
                  gestureStartRef.current = {
                    x: nativeEvent.pageX ?? 0,
                    y: nativeEvent.pageY ?? 0,
                  };
                  setIsDraggingHero(true);
                  if (isWeb) {
                    setIsWebDragging(true);
                    handleWebDragClientY(
                      nativeEvent.clientY ?? nativeEvent.pageY ?? 0,
                    );
                  } else {
                    handleNativeDragEvent(nativeEvent.locationY ?? 0);
                  }
                }}
                onResponderMove={(event) => {
                  const nativeEvent = event.nativeEvent as unknown as {
                    clientY?: number;
                    pageY?: number;
                    locationY?: number;
                  };
                  if (isWeb) {
                    if (!isWebDragging) return;
                    handleWebDragClientY(
                      nativeEvent.clientY ?? nativeEvent.pageY ?? 0,
                    );
                  } else {
                    handleNativeDragEvent(nativeEvent.locationY ?? 0);
                  }
                }}
                onResponderRelease={() => {
                  gestureStartRef.current = null;
                  setIsDraggingHero(false);
                  if (isWeb) setIsWebDragging(false);
                  triggerBounce();
                }}
                onResponderTerminate={() => {
                  gestureStartRef.current = null;
                  setIsDraggingHero(false);
                  if (isWeb) setIsWebDragging(false);
                }}
                style={
                  isWeb
                    ? ({
                        cursor: "ns-resize",
                        userSelect: "none",
                      } as never)
                    : undefined
                }
                className="items-center justify-center rounded-full bg-sky-50/90 p-2.5 dark:bg-sky-950/35"
              >
                <WaterVesselGlyph
                  idSuffix={`hero-${heroVessel.id}`}
                  silhouette={heroVessel.silhouette}
                  shape={heroShape}
                  fillRatio={fillRatio}
                  size={heroGlyphSize}
                  isDark={isDark}
                  isHero
                  isRTL={isRTL}
                />
              </View>

              {/* High-contrast hero readout — Dual-Coding visual + exact value */}
              <Text
                style={{ fontVariant: ["tabular-nums"] }}
                className="mt-1.5 w-full text-center text-3xl font-black tracking-tight text-slate-900 dark:text-white"
              >
                {formattedCurrentAmount}
              </Text>
              <Text
                style={{ fontVariant: ["tabular-nums"] }}
                className="mt-0.5 w-full text-center text-xs font-semibold text-sky-700 dark:text-sky-300"
              >
                {t("home.addWater.labels.heroMeta", {
                  percent: fillPercent,
                  capacity: formatVolumeLabel(
                    heroVessel.capacityMl,
                    unit,
                    unitLabel,
                    isRTL,
                  ),
                })}
              </Text>
              <Text className="mt-0.5 w-full text-center text-[11px] font-medium text-slate-400 dark:text-slate-500">
                {t("home.addWater.labels.dragHint")}
              </Text>
            </Animated.View>

            {/* Whisper-clean adaptive scale ruler */}
            <View
              testID="add-water-scale-ticks"
              accessibilityLabel={t("home.addWater.labels.scaleLabel")}
              className="mt-2.5 w-full px-2"
            >
              <View className="h-0.5 w-full rounded-full bg-sky-100 dark:bg-zinc-800" />
              <View className="flex-row items-start justify-between">
                {scaleTicks.map((tick, index) => (
                  <View
                    key={`${heroVessel.id}-${heroVessel.capacityMl}-${unit}-${tick.ratio}`}
                    testID={`add-water-scale-tick-${index}`}
                    className="items-center"
                  >
                    <View className="h-2 w-0.5 rounded-full bg-sky-400/80 dark:bg-sky-500/80" />
                    <Text
                      style={{ fontVariant: ["tabular-nums"] }}
                      className="mt-1 text-[10px] font-semibold text-slate-500 dark:text-slate-400"
                    >
                      {formatVolumeNumber(tick.ml, unit)}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          </View>
        ) : null}

        {/* Sleek centered manual numeric input (manual-first without boxy noise) */}
        <View className="mt-3 items-center">
          <View
            className={`w-full max-w-[260px] flex-row items-center overflow-hidden rounded-2xl border bg-slate-50/90 px-3.5 dark:bg-zinc-900 ${
              validationError || isOverflowActive
                ? "border-red-500 dark:border-red-400"
                : "border-slate-200 dark:border-zinc-800"
            }`}
          >
            <Ionicons
              name="water-outline"
              size={17}
              color={
                validationError || isOverflowActive
                  ? isDark
                    ? "#f87171"
                    : "#dc2626"
                  : isDark
                    ? "#38bdf8"
                    : "#0284c7"
              }
            />
            <TextInput
              testID="add-water-manual-input"
              accessibilityLabel={t("home.addWater.labels.manualAmount")}
              keyboardType={Platform.OS === "ios" ? "decimal-pad" : "numeric"}
              value={manualInputText}
              onChangeText={handleManualInputChange}
              placeholder={t("home.addWater.labels.manualPlaceholder", {
                unit: unitLabel,
              })}
              placeholderTextColor={isDark ? "#64748b" : "#94a3b8"}
              style={{
                fontVariant: ["tabular-nums"],
                textAlign: "center",
                minWidth: 0,
              }}
              className="h-11 flex-1 px-2 text-base font-extrabold text-slate-900 dark:text-white"
            />
            <Text className="shrink-0 text-sm font-bold text-sky-700 dark:text-sky-300">
              {unitLabel}
            </Text>
          </View>

          {validationError ? (
            <Text
              testID="add-water-validation-error"
              accessibilityRole="alert"
              className="mt-1.5 text-center text-xs font-semibold text-red-600 dark:text-red-400"
            >
              {validationError === "invalid"
                ? t("home.addWater.warnings.invalidNumber")
                : t("home.addWater.warnings.nonPositive")}
            </Text>
          ) : null}

          {/* Auto-swap indicator & compact revert pill */}
          {autoSwap && !isOverflowActive ? (
            <View
              testID="add-water-autoswap-chip"
              accessibilityLiveRegion="polite"
              className="mt-2.5 w-full flex-row items-center justify-between gap-2 rounded-full bg-sky-50 px-3.5 py-2 dark:bg-sky-950/70"
            >
              <View className="flex-1 flex-row items-center gap-1.5">
                <Ionicons
                  name="swap-horizontal"
                  size={14}
                  color={isDark ? "#7dd3fc" : "#0369a1"}
                />
                <Text className="flex-1 text-[11px] font-semibold text-sky-900 dark:text-sky-200">
                  {t("home.addWater.autoSwap.badge", {
                    reason: autoSwapReasonText,
                    vessel: heroLabel,
                  })}
                </Text>
              </View>
              <Pressable
                testID="add-water-autoswap-revert-btn"
                accessibilityRole="button"
                accessibilityLabel={t("home.addWater.autoSwap.revertA11y", {
                  vessel: previousVesselLabel,
                })}
                onPress={revertAutoSwap}
                className="rounded-full bg-sky-600 px-3 py-1 active:opacity-80"
              >
                <Text className="text-[11px] font-bold text-white">
                  {t("home.addWater.autoSwap.revert")}
                </Text>
              </Pressable>
            </View>
          ) : null}

          {boundaryState === "near_promote" || boundaryState === "near_demote" ? (
            <Text
              testID="add-water-boundary-hint"
              className="mt-1.5 text-center text-[11px] font-medium text-sky-700 dark:text-sky-300"
            >
              {boundaryState === "near_promote"
                ? t("home.addWater.autoSwap.nearPromote")
                : t("home.addWater.autoSwap.nearDemote")}
            </Text>
          ) : null}
        </View>

        {/* Full visible vessel grid (ALL cups visible at once — no horizontal scroll!) */}
        {!isOverflowActive ? (
          <View
            testID="add-water-side-strip"
            accessibilityLabel={t("home.addWater.labels.vesselsListLabel")}
            className="mt-2.5 w-full flex-row flex-wrap items-stretch justify-center gap-1.5"
          >
            {orderedLayout.startSide.map(renderSideCup)}
            <View
              testID={`add-water-center-marker-${heroVessel.id}`}
              className="relative items-center justify-center rounded-2xl border-2 border-sky-500 bg-sky-50 px-1.5 py-1.5 dark:border-sky-400 dark:bg-sky-950"
              style={{ width: responsiveSize(78, { min: 72, max: 86 }) }}
            >
              {heroVessel.isCustom ? (
                <View
                  testID={`add-water-custom-dot-${heroVessel.id}`}
                  className="absolute end-1.5 top-1.5 h-2 w-2 rounded-full bg-indigo-500"
                />
              ) : null}
              <WaterVesselGlyph
                idSuffix={`center-${heroVessel.id}`}
                silhouette={heroVessel.silhouette}
                shape={heroShape}
                fillRatio={Math.max(0.45, fillRatio)}
                size={sideGlyphSize}
                isDark={isDark}
                isRTL={isRTL}
              />
              <Text
                numberOfLines={1}
                className="mt-0.5 text-[10px] font-extrabold text-sky-900 dark:text-sky-100"
              >
                {heroLabel}
              </Text>
              <Text
                style={{ fontVariant: ["tabular-nums"] }}
                className="text-[10px] font-bold text-sky-700 dark:text-sky-300"
              >
                {formatVolumeLabel(heroVessel.capacityMl, unit, unitLabel, isRTL)}
              </Text>
            </View>
            {orderedLayout.endSide.map(renderSideCup)}
          </View>
        ) : null}



        {/* Calm, low-anxiety multi-stage guidance (always visible & accessible) */}
        <View
          testID="add-water-multistage-guidance"
          accessible
          className="mt-3 flex-row items-center justify-center gap-1.5 px-2 pb-1"
        >
          <Ionicons
            name="information-circle-outline"
            size={14}
            color={isDark ? "#64748b" : "#94a3b8"}
          />
          <Text className="flex-1 text-[11px] leading-4 text-slate-500 dark:text-slate-400">
            {t("home.addWater.guidance.multiStageCombined", {
              title: t("home.addWater.guidance.multiStageTitle"),
              body: t("home.addWater.guidance.multiStageBody"),
            })}
          </Text>
        </View>
      </ScrollView>

      {/* Thumb-zone bottom action dock (Fitts's Law — clean non-overlapping footer) */}
      <View
        className="z-20 border-t border-slate-200/80 bg-white px-4 pb-3 pt-2.5 dark:border-zinc-800 dark:bg-zinc-950"
      >
        <FocusHighlight id="water_intake" borderRadius={24}>
          <View className="flex-row items-center justify-center gap-2.5">
            <Pressable
              testID="add-water-undo-cancel-btn"
              accessibilityRole="button"
              accessibilityState={{ disabled: false }}
              onPress={undoOrCancelRestore}
              style={{ minHeight: actionMinHeight }}
              className="items-center justify-center rounded-full bg-slate-100 px-4 active:opacity-80 dark:bg-zinc-800"
            >
              <Text className="text-center text-xs font-bold text-slate-700 dark:text-slate-200">
                {t("home.addWater.labels.undoCancel")}
              </Text>
            </Pressable>

            <Pressable
              testID="add-water-full-btn"
              accessibilityRole="button"
              onPress={() => {
                fillHeroCup();
                triggerBounce();
              }}
              style={{ minHeight: actionMinHeight }}
              className="items-center justify-center rounded-full bg-sky-100 px-4 active:opacity-80 dark:bg-sky-950"
            >
              <Text className="text-center text-xs font-bold text-sky-800 dark:text-sky-200">
                {t("home.addWater.labels.fillCup")}
              </Text>
            </Pressable>

            <Pressable
              testID="add-water-submit-btn"
              accessibilityRole="button"
              disabled={!canSave}
              accessibilityState={{ disabled: !canSave }}
              onPress={handleSavePress}
              style={{ minHeight: actionMinHeight }}
              className={`flex-1 items-center justify-center rounded-full px-5 ${
                cooldownActive
                  ? "bg-red-600 dark:bg-red-700"
                  : canSave
                    ? "bg-sky-600 active:bg-sky-500"
                    : "bg-slate-200 dark:bg-zinc-800"
              }`}
            >
              <Text
                className={`text-center text-sm font-extrabold ${
                  cooldownActive || canSave
                    ? "text-white"
                    : "text-slate-400 dark:text-zinc-500"
                }`}
              >
                {cooldownActive
                  ? t("home.addWater.labels.saveCooldown", {
                      seconds: cooldownSecondsDisplay,
                    })
                  : volumeMl > 0
                    ? t("home.addWater.labels.saveWithAmount", {
                        amount: formattedCurrentAmount,
                      })
                    : t("home.addWater.labels.save")}
              </Text>
            </Pressable>
          </View>
        </FocusHighlight>
      </View>

      {/* Dedicated clean full-screen Vessel Customization Studio */}
      {customizeOpen ? (
        <VesselCustomizeStudio
          visible
          onClose={() => setCustomizeOpen(false)}
          sourceVessel={heroVessel}
          sourceShape={heroShape}
          unit={unit}
          unitLabel={unitLabel}
          isDark={isDark}
          isRTL={isRTL}
          isSourcePinned={isHeroPinned}
          onCreateCustomVessel={createCustomVessel}
          onUpdateCustomVessel={updateCustomVessel}
          onDeleteCustomVessel={deleteCustomVessel}
          onTogglePinPreferred={togglePinPreferredVessel}
        />
      ) : null}
    </KeyboardAvoidingView>
  );
};
