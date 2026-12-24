import { memo } from "react";
import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { NutritionSystemMode } from "@/src/types/nutritionSystem";
import { FocusHighlight } from "@/src/components/FocusHighlight";
import type { SummaryStripItem } from "../../shared/useNutritionSystemController";

interface TierButtonProps {
  tier: NutritionSystemMode;
  badge: string;
  title: string;
  selected: boolean;
  highlightBadge?: boolean;
  onSelect: (tier: NutritionSystemMode) => void;
}

const TierSwitchButton = memo(function TierSwitchButton({
  tier,
  badge,
  title,
  selected,
  highlightBadge = false,
  onSelect,
}: TierButtonProps) {
  const badgeClass = selected
    ? "text-emerald-100 dark:text-zinc-900"
    : highlightBadge
      ? "text-emerald-700 dark:text-lime-400"
      : "text-gray-500 dark:text-gray-400";

  return (
    <Pressable
      testID={`tier-switch-${tier}`}
      accessibilityRole="button"
      accessibilityLabel={`${badge} ${title}`}
      accessibilityState={{ selected }}
      onPress={() => onSelect(tier)}
      className={`flex-1 rounded-xl border px-2.5 py-2 ${
        selected
          ? "border-emerald-600 bg-emerald-600 dark:border-lime-500 dark:bg-lime-500"
          : "border-emerald-200 bg-white/90 dark:border-zinc-700 dark:bg-zinc-900"
      }`}
    >
      <Text className={`text-[10px] font-bold uppercase ${badgeClass}`}>
        {badge}
      </Text>
      <Text
        numberOfLines={1}
        className={`text-xs font-extrabold ${
          selected
            ? "text-white dark:text-black"
            : "text-gray-800 dark:text-gray-200"
        }`}
      >
        {title}
      </Text>
    </Pressable>
  );
});

const SummaryMetricTile = memo(function SummaryMetricTile({
  item,
}: {
  item: SummaryStripItem;
}) {
  return (
    <View className="min-w-[92px] flex-1 rounded-xl bg-white/90 p-2.5 dark:bg-zinc-900/90">
      <Text className="text-[11px] text-gray-500 dark:text-gray-400">
        {item.label}
      </Text>
      <Text
        style={{ fontVariant: ["tabular-nums"] }}
        className={`text-sm font-extrabold ${
          item.accent
            ? "text-emerald-700 dark:text-lime-400"
            : "text-gray-900 dark:text-white"
        }`}
      >
        {item.valueText}
      </Text>
    </View>
  );
});

interface ScreenHeaderCardProps {
  systemTier: NutritionSystemMode;
  subtitle: string;
  summaryItems: SummaryStripItem[];
  onSelectTier: (tier: NutritionSystemMode) => void;
}

export const ScreenHeaderCard = memo(function ScreenHeaderCard({
  systemTier,
  subtitle,
  summaryItems,
  onSelectTier,
}: ScreenHeaderCardProps) {
  const { t } = useTranslation();

  return (
    <View className="gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/80 p-4 dark:border-emerald-900/50 dark:bg-emerald-950/30">
      <Text className="text-lg font-extrabold text-emerald-950 dark:text-emerald-100">
        {t("nutritionSystem.title")}
      </Text>
      <Text className="text-xs text-emerald-800 dark:text-emerald-300">
        {subtitle}
      </Text>

      <FocusHighlight id="tier-switcher" borderRadius={14}>
        <View className="mt-1 flex-row gap-2">
          <TierSwitchButton
            tier="standard"
            badge={t("nutritionSystem.tiers.tier1Badge")}
            title={t("nutritionSystem.tiers.tier1Title")}
            selected={systemTier === "standard"}
            onSelect={onSelectTier}
          />
          <TierSwitchButton
            tier="recommended"
            badge={t("nutritionSystem.tiers.tier2Badge")}
            title={t("nutritionSystem.tiers.tier2Title")}
            selected={systemTier === "recommended"}
            highlightBadge
            onSelect={onSelectTier}
          />
          <TierSwitchButton
            tier="advanced"
            badge={t("nutritionSystem.tiers.tier3Badge")}
            title={t("nutritionSystem.tiers.tier3Title")}
            selected={systemTier === "advanced"}
            onSelect={onSelectTier}
          />
        </View>
      </FocusHighlight>

      <View className="mt-1 flex-row flex-wrap gap-2">
        {summaryItems.map((item) => (
          <SummaryMetricTile key={item.id} item={item} />
        ))}
      </View>
    </View>
  );
});
