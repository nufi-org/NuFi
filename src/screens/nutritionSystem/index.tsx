import { useEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import {
  Keyboard,
  Pressable,
  ScrollView,
  Text,
  View,
  type ScrollViewInstance,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import ScreenView from "@/src/components/ScreenView";
import {
  FocusHighlight,
  FocusHighlightProvider,
} from "@/src/components/FocusHighlight";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import type { NutritionSystemMode } from "@/src/types/nutritionSystem";
import {
  resolveNutritionFocusDestination,
  type NutritionSystemTab,
  type ResolvedNutritionFocus,
} from "@/src/utils/navigation/focusTarget";
import StandardTierSection from "./components/StandardTierSection";
import RecommendedTierSection from "./components/RecommendedTierSection";
import PhysiologySection from "./components/PhysiologySection";
import ScheduleSection from "./components/ScheduleSection";
import EnergyMacrosSection from "./components/EnergyMacrosSection";
import CalibrationSection from "./components/CalibrationSection";
import CapabilitiesInsightsCard from "./components/CapabilitiesInsightsCard";

type SystemTab = NutritionSystemTab;

const TABS: SystemTab[] = [
  "physiology",
  "schedule",
  "macros",
  "calibration",
];

const NutritionSystemScreen = () => {
  const { t } = useTranslation();
  const params = useLocalSearchParams<{
    focusIntent?: string | string[];
    focusTab?: string | string[];
    focusSection?: string | string[];
    focusDay?: string | string[];
    focusExpand?: string | string[];
    focusTs?: string | string[];
  }>();
  const [tabOverride, setTabOverride] = useState<{
    sig: string | null;
    tab: SystemTab;
  } | null>(null);
  const [contentReady, setContentReady] = useState(false);
  const scrollViewRef = useRef<ScrollViewInstance | null>(null);
  const contentRef = useRef<ComponentRef<typeof View> | null>(null);

  const hydrate = useNutritionSystemStore((s) => s.hydrate);
  const flushPersistence = useNutritionSystemStore((s) => s.flushPersistence);
  const systemTier = useNutritionSystemStore((s) => s.state.systemTier);
  const setSystemTier = useNutritionSystemStore((s) => s.setSystemTier);

  const standardBmrKcal = useNutritionSystemStore((s) => s.plan.standard.bmrKcal);
  const standardTdeeKcal = useNutritionSystemStore(
    (s) => s.plan.standard.tdeeKcal,
  );
  const standardTargetKcal = useNutritionSystemStore(
    (s) => s.plan.standard.targetCalories,
  );

  const recommendedBmrKcal = useNutritionSystemStore(
    (s) => s.plan.recommended.combinedBmrKcal,
  );
  const recommendedTdeeKcal = useNutritionSystemStore(
    (s) => s.plan.recommended.tdeeKcal,
  );
  const recommendedTargetKcal = useNutritionSystemStore(
    (s) => s.plan.recommended.targetCalories,
  );

  const combinedBmrKcal = useNutritionSystemStore(
    (s) => s.plan.energy.combinedBmrKcal,
  );
  const weeklyAverageTdeeKcal = useNutritionSystemStore(
    (s) => s.plan.energy.weeklyAverageTdeeKcal,
  );
  const weeklyAverageTargetKcal = useNutritionSystemStore(
    (s) => s.plan.macros.weeklyAverageTargetKcal,
  );

  useEffect(() => {
    hydrate();
    const rafId = requestAnimationFrame(() => {
      setContentReady(true);
    });
    return () => {
      cancelAnimationFrame(rafId);
      flushPersistence();
    };
  }, [hydrate, flushPersistence]);

  const resolvedFocus = useMemo(
    () =>
      resolveNutritionFocusDestination(
        {
          focusIntent: params.focusIntent,
          focusTab: params.focusTab,
          focusSection: params.focusSection,
          focusDay: params.focusDay,
          focusExpand: params.focusExpand,
          focusTs: params.focusTs,
        },
        systemTier,
      ),
    [
      params.focusIntent,
      params.focusTab,
      params.focusSection,
      params.focusDay,
      params.focusExpand,
      params.focusTs,
      systemTier,
    ],
  );

  const focusHasTarget = Boolean(
    resolvedFocus.tab ||
      resolvedFocus.section ||
      resolvedFocus.day ||
      resolvedFocus.expand,
  );
  const focusSignature = focusHasTarget
    ? (resolvedFocus.nonce ??
      `${resolvedFocus.tab ?? ""}:${resolvedFocus.section ?? ""}:${resolvedFocus.day ?? ""}:${resolvedFocus.expand ?? ""}`)
    : null;

  const activeTab: SystemTab =
    tabOverride && tabOverride.sig === focusSignature
      ? tabOverride.tab
      : (resolvedFocus.tab ?? "physiology");

  const activeFocus: ResolvedNutritionFocus | null =
    contentReady && focusSignature
      ? { ...resolvedFocus, nonce: focusSignature }
      : null;

  const handleSelectTier = (tier: NutritionSystemMode) => {
    if (tier === systemTier) return;
    Keyboard.dismiss();
    setSystemTier(tier);
  };

  const handleSelectTab = (tab: SystemTab) => {
    if (tab === activeTab) return;
    Keyboard.dismiss();
    setTabOverride({ sig: focusSignature, tab });
  };

  const isStandard = systemTier === "standard";
  const isRecommended = systemTier === "recommended";
  const isAdvanced = systemTier === "advanced";

  const kcalUnit = t("nutritionSystem.summaryStrip.kcalUnit");
  const activeBmr = isStandard
    ? standardBmrKcal
    : isRecommended
      ? recommendedBmrKcal
      : combinedBmrKcal;
  const activeTdee = isStandard
    ? standardTdeeKcal
    : isRecommended
      ? recommendedTdeeKcal
      : weeklyAverageTdeeKcal;
  const activeTarget = isStandard
    ? standardTargetKcal
    : isRecommended
      ? recommendedTargetKcal
      : weeklyAverageTargetKcal;

  const bmrValueText = `${activeBmr} ${kcalUnit}`;
  const tdeeValueText = `${activeTdee} ${kcalUnit}`;
  const targetValueText = `${activeTarget} ${kcalUnit}`;

  return (
    <SafeAreaView edges={["bottom"]} className="flex-1 bg-white dark:bg-black">
      <ScreenView>
        <ScrollView
          ref={scrollViewRef}
          className="flex-1"
          showsVerticalScrollIndicator={false}
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          bounces={false}
        >
          <View ref={contentRef} collapsable={false} className="gap-4 p-4 pb-12">
            <FocusHighlightProvider
              scrollViewRef={scrollViewRef}
              contentRef={contentRef}
              targetId={activeFocus?.section ?? null}
              targetNonce={activeFocus?.nonce ?? null}
            >
              {/* Header & Live Summary Strip */}
              <View className="gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/80 p-4 dark:border-emerald-900/50 dark:bg-emerald-950/30">
                <Text className="text-lg font-extrabold text-emerald-950 dark:text-emerald-100">
                  {t("nutritionSystem.title")}
                </Text>
                <Text className="text-xs text-emerald-800 dark:text-emerald-300">
                  {isStandard
                    ? t("nutritionSystem.tiers.standardSubtitle")
                    : isRecommended
                      ? t("nutritionSystem.tiers.recommendedSubtitle")
                      : t("nutritionSystem.subtitle")}
                </Text>

                {/* 3-Tier Mode Switcher */}
                <FocusHighlight id="tier-switcher" borderRadius={14}>
                  <View className="mt-1 flex-row gap-2">
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: isStandard }}
                  onPress={() => handleSelectTier("standard")}
                  className={`flex-1 rounded-xl border px-2.5 py-2 ${
                    isStandard
                      ? "border-emerald-600 bg-emerald-600 dark:border-lime-500 dark:bg-lime-500"
                      : "border-emerald-200 bg-white/90 dark:border-zinc-700 dark:bg-zinc-900"
                  }`}
                >
                  <Text
                    className={`text-[10px] font-bold uppercase ${
                      isStandard
                        ? "text-emerald-100 dark:text-zinc-900"
                        : "text-gray-500 dark:text-gray-400"
                    }`}
                  >
                    {t("nutritionSystem.tiers.tier1Badge")}
                  </Text>
                  <Text
                    numberOfLines={1}
                    className={`text-xs font-extrabold ${
                      isStandard
                        ? "text-white dark:text-black"
                        : "text-gray-800 dark:text-gray-200"
                    }`}
                  >
                    {t("nutritionSystem.tiers.tier1Title")}
                  </Text>
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: isRecommended }}
                  onPress={() => handleSelectTier("recommended")}
                  className={`flex-1 rounded-xl border px-2.5 py-2 ${
                    isRecommended
                      ? "border-emerald-600 bg-emerald-600 dark:border-lime-500 dark:bg-lime-500"
                      : "border-emerald-200 bg-white/90 dark:border-zinc-700 dark:bg-zinc-900"
                  }`}
                >
                  <Text
                    className={`text-[10px] font-bold uppercase ${
                      isRecommended
                        ? "text-emerald-100 dark:text-zinc-900"
                        : "text-emerald-700 dark:text-lime-400"
                    }`}
                  >
                    {t("nutritionSystem.tiers.tier2Badge")}
                  </Text>
                  <Text
                    numberOfLines={1}
                    className={`text-xs font-extrabold ${
                      isRecommended
                        ? "text-white dark:text-black"
                        : "text-gray-800 dark:text-gray-200"
                    }`}
                  >
                    {t("nutritionSystem.tiers.tier2Title")}
                  </Text>
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: isAdvanced }}
                  onPress={() => handleSelectTier("advanced")}
                  className={`flex-1 rounded-xl border px-2.5 py-2 ${
                    isAdvanced
                      ? "border-emerald-600 bg-emerald-600 dark:border-lime-500 dark:bg-lime-500"
                      : "border-emerald-200 bg-white/90 dark:border-zinc-700 dark:bg-zinc-900"
                  }`}
                >
                  <Text
                    className={`text-[10px] font-bold uppercase ${
                      isAdvanced
                        ? "text-emerald-100 dark:text-zinc-900"
                        : "text-gray-500 dark:text-gray-400"
                    }`}
                  >
                    {t("nutritionSystem.tiers.tier3Badge")}
                  </Text>
                  <Text
                    numberOfLines={1}
                    className={`text-xs font-extrabold ${
                      isAdvanced
                        ? "text-white dark:text-black"
                        : "text-gray-800 dark:text-gray-200"
                    }`}
                  >
                    {t("nutritionSystem.tiers.tier3Title")}
                  </Text>
                </Pressable>
                  </View>
                </FocusHighlight>

              <View className="mt-1 flex-row flex-wrap gap-2">
                <View className="min-w-[92px] flex-1 rounded-xl bg-white/90 p-2.5 dark:bg-zinc-900/90">
                  <Text className="text-[11px] text-gray-500 dark:text-gray-400">
                    {isStandard
                      ? t("nutritionSystem.summaryStrip.standardBmr")
                      : t("nutritionSystem.summaryStrip.combinedBmr")}
                  </Text>
                  <Text
                    style={{ fontVariant: ["tabular-nums"] }}
                    className="text-sm font-extrabold text-gray-900 dark:text-white"
                  >
                    {bmrValueText}
                  </Text>
                </View>

                <View className="min-w-[92px] flex-1 rounded-xl bg-white/90 p-2.5 dark:bg-zinc-900/90">
                  <Text className="text-[11px] text-gray-500 dark:text-gray-400">
                    {isStandard
                      ? t("nutritionSystem.summaryStrip.standardTdee")
                      : isRecommended
                        ? t("nutritionSystem.summaryStrip.recommendedTdee")
                        : t("nutritionSystem.summaryStrip.weeklyTdee")}
                  </Text>
                  <Text
                    style={{ fontVariant: ["tabular-nums"] }}
                    className="text-sm font-extrabold text-gray-900 dark:text-white"
                  >
                    {tdeeValueText}
                  </Text>
                </View>

                <View className="min-w-[92px] flex-1 rounded-xl bg-white/90 p-2.5 dark:bg-zinc-900/90">
                  <Text className="text-[11px] text-gray-500 dark:text-gray-400">
                    {t("nutritionSystem.summaryStrip.dailyTarget")}
                  </Text>
                  <Text
                    style={{ fontVariant: ["tabular-nums"] }}
                    className="text-sm font-extrabold text-emerald-700 dark:text-lime-400"
                  >
                    {targetValueText}
                  </Text>
                </View>
              </View>
            </View>

            {/* Tier 3 Horizontal Section Switcher */}
            {isAdvanced ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                contentContainerClassName="gap-2 py-0.5"
              >
                {TABS.map((tab) => {
                  const selected = tab === activeTab;
                  return (
                    <Pressable
                      key={tab}
                      onPress={() => handleSelectTab(tab)}
                      className={`rounded-xl border px-3.5 py-2 ${
                        selected
                          ? "border-emerald-600 bg-emerald-600 dark:border-lime-500 dark:bg-lime-500"
                          : "border-gray-300 bg-gray-50 dark:border-zinc-700 dark:bg-zinc-900"
                      }`}
                    >
                      <Text
                        className={`text-xs font-bold ${
                          selected
                            ? "text-white dark:text-black"
                            : "text-gray-700 dark:text-gray-300"
                        }`}
                      >
                        {t(`nutritionSystem.tabs.${tab}`)}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            ) : null}

              {/* Active Tier Content (mounted after push animation settles) */}
              {contentReady ? (
                <>
                  {isStandard ? (
                    <StandardTierSection
                      focusExpand={activeFocus?.expand}
                      focusNonce={activeFocus?.nonce}
                    />
                  ) : isRecommended ? (
                    <RecommendedTierSection
                      focusExpand={activeFocus?.expand}
                      focusNonce={activeFocus?.nonce}
                    />
                  ) : (
                    <>
                      {activeTab === "physiology" && (
                        <PhysiologySection
                          focusExpand={activeFocus?.expand}
                          focusNonce={activeFocus?.nonce}
                        />
                      )}
                      {activeTab === "schedule" && (
                        <ScheduleSection
                          focusDay={activeFocus?.day}
                          focusExpand={activeFocus?.expand}
                          focusNonce={activeFocus?.nonce}
                        />
                      )}
                      {activeTab === "macros" && <EnergyMacrosSection />}
                      {activeTab === "calibration" && <CalibrationSection />}
                    </>
                  )}
                  <CapabilitiesInsightsCard />
                </>
              ) : null}
            </FocusHighlightProvider>
          </View>
        </ScrollView>
      </ScreenView>
    </SafeAreaView>
  );
};

export default NutritionSystemScreen;
