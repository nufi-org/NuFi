import React from "react";
import { Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { safeTranslate } from "@/src/i18n/safeTranslate";
import type { LocalizedFoodImpact } from "@/src/utils/aiRecommendations";
import { buildFoodImpactViewModel } from "./foodImpactViewModel";

const NoteTagGroup = ({
  idPrefix,
  title,
  titleClass,
  notes,
  chipClass,
  textClass,
}: {
  idPrefix: string;
  title?: string;
  titleClass?: string;
  notes: string[];
  chipClass: string;
  textClass: string;
}) => (
  <View className="gap-1">
    {title ? <Text className={titleClass}>{title}</Text> : null}
    <View className="flex-row flex-wrap gap-1.5">
      {notes.map((note, idx) => (
        <View key={`${idPrefix}-${idx}`} className={`rounded-md px-2 py-1 ${chipClass}`}>
          <Text className={`text-[11px] ${textClass}`}>{note}</Text>
        </View>
      ))}
    </View>
  </View>
);

const hasFoodImpactMetadata = (item: LocalizedFoodImpact, vm: ReturnType<typeof buildFoodImpactViewModel>) => {
  if (item.lookupSource) return true;
  if (item.referenceCitation) return true;
  if (item.novaGroup !== null) return true;
  if (item.lookupStatus === "unverified_lookup") return true;
  return Boolean(vm.originLabel || vm.groundingLabel);
};

const FoodImpactMetadataRow = ({
  item,
  vm,
  lang,
  t,
}: {
  item: LocalizedFoodImpact;
  vm: ReturnType<typeof buildFoodImpactViewModel>;
  lang: string;
  t: ReturnType<typeof useTranslation>["t"];
}) => (
  <View className="gap-1">
    <View className="flex-row flex-wrap items-center gap-1.5">
      {item.novaGroup !== null ? (
        <View className="rounded-md border border-gray-200 bg-gray-50 px-2 py-0.5 dark:border-zinc-700 dark:bg-zinc-800">
          <Text className="text-[10px] font-bold text-gray-700 dark:text-gray-300">
            {safeTranslate(
              t,
              "aiRecommendation.ui.novaGroupLabel",
              { group: item.novaGroup },
              { language: lang },
            )}
          </Text>
        </View>
      ) : null}
      {vm.originBadgeText ? (
        <View
          testID={`ai-food-origin-${item.id}`}
          className="rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 dark:border-indigo-800/60 dark:bg-indigo-950/40"
        >
          <Text className="text-[10px] font-bold text-indigo-800 dark:text-indigo-200">
            {vm.originBadgeText}
          </Text>
        </View>
      ) : null}
      {vm.groundingBadgeText ? (
        <View
          testID={`ai-food-grounding-${item.id}`}
          className={`rounded-md border px-2 py-0.5 ${vm.groundingBadgeClasses}`}
        >
          <Text className={`text-[10px] font-bold ${vm.groundingTextClasses}`}>
            {vm.groundingBadgeText}
          </Text>
        </View>
      ) : null}
    </View>
    <Text className="text-[10px] font-medium text-gray-500 dark:text-gray-400">
      {vm.referenceText}
    </Text>
  </View>
);

const FoodImpactHeader = ({
  item,
  vm,
  lang,
  t,
}: {
  item: LocalizedFoodImpact;
  vm: ReturnType<typeof buildFoodImpactViewModel>;
  lang: string;
  t: ReturnType<typeof useTranslation>["t"];
}) => (
  <View className="flex-row items-start justify-between gap-2">
    <View className="flex-1 gap-0.5">
      <Text className="text-sm font-bold text-gray-950 dark:text-white">
        {item.name}
      </Text>
      <Text className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">
        {vm.macroMetaText}
      </Text>
    </View>

    <View className={`rounded-md px-2 py-0.5 ${vm.tierStyle.badge}`}>
      <Text className={`text-[11px] font-bold ${vm.tierStyle.text}`}>
        {safeTranslate(
          t,
          `aiRecommendation.tiers.${item.qualityTier}`,
          undefined,
          { language: lang },
        )}
      </Text>
    </View>
  </View>
);

const FoodImpactSummary = ({
  item,
  vm,
  lang,
  t,
}: {
  item: LocalizedFoodImpact;
  vm: ReturnType<typeof buildFoodImpactViewModel>;
  lang: string;
  t: ReturnType<typeof useTranslation>["t"];
}) => (
  <View
    className={`flex-row items-start gap-2 rounded-xl border p-2.5 ${vm.impactStyle.badge}`}
  >
    <Ionicons
      name={vm.impactStyle.icon}
      size={15}
      color={vm.impactStyle.color}
      style={{ marginTop: 1 }}
    />
    <View className="flex-1 gap-0.5">
      <Text className={`text-[11px] font-bold ${vm.impactStyle.text}`}>
        {safeTranslate(
          t,
          `aiRecommendation.impactTones.${item.impactTone}`,
          undefined,
          { language: lang },
        )}
      </Text>
      <Text className="text-xs leading-4 text-gray-800 dark:text-gray-200">
        {item.personalImpact}
      </Text>
    </View>
  </View>
);

const FoodImpactNotes = ({
  item,
  showFallbackReasons,
  t,
}: {
  item: LocalizedFoodImpact;
  showFallbackReasons: boolean;
  t: ReturnType<typeof useTranslation>["t"];
}) => (
  <>
    {item.positiveHighlights.length > 0 ? (
      <NoteTagGroup
        idPrefix={`${item.id}-pos`}
        title={t("aiRecommendation.ui.positiveHighlightsTitle")}
        titleClass="text-[10px] font-bold text-emerald-700 dark:text-emerald-400"
        notes={item.positiveHighlights}
        chipClass="bg-emerald-50 dark:bg-emerald-950/40"
        textClass="text-emerald-800 dark:text-emerald-200"
      />
    ) : null}

    {item.cookingAndNutrientNotes.length > 0 ? (
      <NoteTagGroup
        idPrefix={`${item.id}-cook`}
        title={t("aiRecommendation.ui.cookingNotesTitle")}
        titleClass="text-[10px] font-bold text-amber-700 dark:text-amber-400"
        notes={item.cookingAndNutrientNotes}
        chipClass="bg-amber-50 dark:bg-amber-950/40"
        textClass="text-amber-900 dark:text-amber-200"
      />
    ) : null}

    {showFallbackReasons ? (
      <NoteTagGroup
        idPrefix={`${item.id}-r`}
        notes={item.qualityReasons}
        chipClass="bg-gray-100 dark:bg-zinc-800"
        textClass="text-gray-700 dark:text-gray-300"
      />
    ) : null}
  </>
);

export const FoodImpactCard = ({ item }: { item: LocalizedFoodImpact }) => {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const vm = buildFoodImpactViewModel(item, t, lang);

  const showMetadataRow = hasFoodImpactMetadata(item, vm);
  const showFallbackReasons =
    item.positiveHighlights.length === 0 &&
    item.cookingAndNutrientNotes.length === 0 &&
    item.qualityReasons.length > 0;

  return (
    <View
      testID={`ai-food-impact-${item.id}`}
      className="gap-2 rounded-2xl border border-gray-200 bg-white p-3.5 dark:border-zinc-800 dark:bg-zinc-900"
    >
      <FoodImpactHeader item={item} vm={vm} lang={lang} t={t} />
      {showMetadataRow ? (
        <FoodImpactMetadataRow item={item} vm={vm} lang={lang} t={t} />
      ) : null}
      <FoodImpactNotes item={item} showFallbackReasons={showFallbackReasons} t={t} />
      <FoodImpactSummary item={item} vm={vm} lang={lang} t={t} />
    </View>
  );
};
