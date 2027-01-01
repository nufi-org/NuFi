import { useMemo, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useRouter, type Href } from "expo-router";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { SafeAreaView } from "react-native-safe-area-context";
import { useModeTokens } from "@/src/modes/useModeTokens";
import { useProportionalScale } from "@/src/utils/scaling";
import {
  dishCatalogItems,
  filterAndSortDishCatalog,
  getDishCatalogBadgeKeys,
  getDishCatalogName,
  type DishCatalogFilter,
  type DishCatalogItem,
} from "@/src/utils/dishCatalog/catalogData";

const FILTER_OPTIONS: {
  value: DishCatalogFilter;
  label: string;
}[] = [
  { value: "all", label: "dishCatalog.filters.all" },
  { value: "under_review", label: "dishCatalog.filters.underReview" },
  {
    value: "unconfirmed_single_source",
    label: "dishCatalog.filters.unconfirmedSingleSource",
  },
  {
    value: "unverified_source",
    label: "dishCatalog.filters.unverifiedSource",
  },
];

interface FilterOptionProps {
  option: (typeof FILTER_OPTIONS)[number];
  selected: boolean;
  onSelect: (value: DishCatalogFilter) => void;
}

interface DishCatalogCardProps {
  dish: DishCatalogItem;
  isArabic: boolean;
}

const useSizedTypography = () => {
  const tokens = useModeTokens();
  const { responsiveSize } = useProportionalScale();
  const titleSize = responsiveSize(22, { min: 18, max: 30 }) * tokens.fontScale;
  const bodySize = responsiveSize(14, { min: 13, max: 18 }) * tokens.fontScale;
  const cardRadius = responsiveSize(16, { min: 12, max: 22 });
  const minTouchTarget = Math.max(
    tokens.targetSize,
    responsiveSize(44, { min: 44, max: 56 }),
  );
  return { tokens, titleSize, bodySize, cardRadius, minTouchTarget };
};

const FilterOption = ({ option, selected, onSelect }: FilterOptionProps) => {
  const { t } = useTranslation();
  const { tokens, bodySize, minTouchTarget } = useSizedTypography();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={t(option.label)}
      onPress={() => onSelect(option.value)}
      className={`rounded-full border px-3 ${
        selected
          ? "border-emerald-600 bg-emerald-50 dark:border-emerald-400 dark:bg-emerald-950"
          : "border-zinc-300 dark:border-zinc-700"
      }`}
      style={{
        justifyContent: "center",
        minHeight: minTouchTarget,
        paddingHorizontal: tokens.spacing.md,
      }}
    >
      <Text
        className="font-semibold text-zinc-800 dark:text-zinc-100"
        style={{
          fontSize: bodySize,
          lineHeight: bodySize * Math.max(tokens.lineHeightScale, 1.5),
        }}
      >
        {t(option.label)}
      </Text>
    </Pressable>
  );
};

const BadgeNote = ({ label, reason }: { label: string; reason: string }) => {
  const { t } = useTranslation();
  const { tokens, bodySize, cardRadius } = useSizedTypography();
  const lineHeight = bodySize * Math.max(tokens.lineHeightScale, 1.5);
  return (
    <View
      accessible
      accessibilityLabel={t("dishCatalog.badgeAccessibility", {
        badge: label,
        reason,
      })}
      className="bg-amber-50 dark:bg-amber-950/50"
      style={{
        borderRadius: cardRadius,
        gap: tokens.spacing.xs,
        padding: tokens.spacing.md,
      }}
    >
      <Text
        className="font-semibold text-amber-900 dark:text-amber-100"
        style={{ fontSize: bodySize, lineHeight }}
      >
        {label}
      </Text>
      <Text
        className="text-amber-900 dark:text-amber-100"
        style={{ fontSize: bodySize, lineHeight }}
      >
        {reason}
      </Text>
    </View>
  );
};

const getBadgeTexts = (dish: DishCatalogItem, t: TFunction) => {
  if (!dish.badgeCode) return {};
  const keys = getDishCatalogBadgeKeys(dish.badgeCode);
  return { label: t(keys.label), reason: t(keys.reason) };
};

const getCardAccessibilityLabel = ({
  name,
  badgeLabel,
  badgeReason,
  t,
}: {
  name: string;
  badgeLabel: string | undefined;
  badgeReason: string | undefined;
  t: TFunction;
}): string => {
  if (!badgeLabel || !badgeReason) return name;
  const badge = t("dishCatalog.badgeAccessibility", {
    badge: badgeLabel,
    reason: badgeReason,
  });
  return t("dishCatalog.dishRowAccessibility", { name, badge });
};

const DishCatalogCard = ({ dish, isArabic }: DishCatalogCardProps) => {
  const router = useRouter();
  const { t } = useTranslation();
  const { tokens, bodySize, cardRadius, minTouchTarget } = useSizedTypography();
  const lineHeight = bodySize * Math.max(tokens.lineHeightScale, 1.5);
  const name = getDishCatalogName(dish, isArabic);
  const { label: badgeLabel, reason: badgeReason } = getBadgeTexts(dish, t);
  const accessibilityLabel = getCardAccessibilityLabel({
    name,
    badgeLabel,
    badgeReason,
    t,
  });
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={() =>
        router.push(`/(auth)/(tabs)/(foods)/catalog/${dish.dishId}` as Href)
      }
      className="gap-2 border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900"
      style={{
        borderRadius: cardRadius,
        gap: tokens.spacing.sm,
        minHeight: minTouchTarget,
        padding: tokens.spacing.md,
      }}
    >
      <Text
        className="font-bold text-zinc-900 dark:text-zinc-100"
        style={{ fontSize: bodySize, lineHeight }}
      >
        {name}
      </Text>
      {badgeLabel && badgeReason ? (
        <BadgeNote label={badgeLabel} reason={badgeReason} />
      ) : null}
      {isArabic && dish.arabicNameStatus === "machine_draft" ? (
        <Text
          className="text-zinc-600 dark:text-zinc-300"
          style={{ fontSize: bodySize, lineHeight }}
        >
          {t("dishCatalog.arabicNameDraft")}
        </Text>
      ) : null}
    </Pressable>
  );
};

const DishCatalogScreen = () => {
  const { t, i18n } = useTranslation();
  const { tokens, titleSize, bodySize } = useSizedTypography();
  const [filter, setFilter] = useState<DishCatalogFilter>("all");
  const isArabic =
    i18n.resolvedLanguage?.startsWith("ar") ?? i18n.language.startsWith("ar");
  const dishes = useMemo(
    () => filterAndSortDishCatalog(dishCatalogItems, filter, isArabic),
    [filter, isArabic],
  );
  const lineHeight = bodySize * Math.max(tokens.lineHeightScale, 1.5);

  return (
    <SafeAreaView
      edges={["top"]}
      className="flex-1 bg-white dark:bg-zinc-950"
    >
      <ScrollView
        contentContainerStyle={{
          alignSelf: "center",
          gap: tokens.spacing.md,
          padding: tokens.spacing.lg,
          width: "100%",
        }}
      >
        <View className="gap-1">
          <Text
            accessibilityRole="header"
            className="font-bold text-zinc-900 dark:text-zinc-100"
            style={{
              fontSize: titleSize,
              lineHeight: titleSize * Math.max(tokens.lineHeightScale, 1.5),
            }}
          >
            {t("dishCatalog.title")}
          </Text>
          <Text
            className="text-zinc-600 dark:text-zinc-300"
            style={{ fontSize: bodySize, lineHeight }}
          >
            {t("dishCatalog.description")}
          </Text>
        </View>

        <View
          accessibilityRole="radiogroup"
          accessibilityLabel={t("dishCatalog.filterLabel")}
          className="flex-row flex-wrap"
          style={{ gap: tokens.spacing.xs }}
        >
          {FILTER_OPTIONS.map((option) => (
            <FilterOption
              key={option.value}
              option={option}
              selected={filter === option.value}
              onSelect={setFilter}
            />
          ))}
        </View>

        <Text
          accessibilityLiveRegion="polite"
          className="text-zinc-600 dark:text-zinc-300"
          style={{ fontSize: bodySize, lineHeight }}
        >
          {t("dishCatalog.resultsCount", { count: dishes.length })}
        </Text>

        {dishes.length === 0 ? (
          <Text
            className="text-zinc-600 dark:text-zinc-300"
            style={{ fontSize: bodySize, lineHeight }}
          >
            {t("dishCatalog.emptyFilter")}
          </Text>
        ) : (
          <View style={{ gap: tokens.spacing.sm }}>
            {dishes.map((dish) => (
              <DishCatalogCard
                key={dish.dishId}
                dish={dish}
                isArabic={isArabic}
              />
            ))}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

export default DishCatalogScreen;
