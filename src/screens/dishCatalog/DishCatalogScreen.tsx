import { useMemo, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useRouter, type Href } from "expo-router";
import { useTranslation } from "react-i18next";
import { SafeAreaView } from "react-native-safe-area-context";
import { useModeTokens } from "@/src/modes/useModeTokens";
import { useProportionalScale } from "@/src/utils/scaling";
import {
  dishCatalogItems,
  filterAndSortDishCatalog,
  getDishCatalogBadgeKeys,
  getDishCatalogName,
  type DishCatalogFilter,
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

const DishCatalogScreen = () => {
  const router = useRouter();
  const { t, i18n } = useTranslation();
  const tokens = useModeTokens();
  const { responsiveSize } = useProportionalScale();
  const [filter, setFilter] = useState<DishCatalogFilter>("all");
  const isArabic =
    i18n.resolvedLanguage?.startsWith("ar") ?? i18n.language.startsWith("ar");
  const dishes = useMemo(
    () => filterAndSortDishCatalog(dishCatalogItems, filter, isArabic),
    [filter, isArabic],
  );
  const titleSize = responsiveSize(22, { min: 18, max: 30 }) * tokens.fontScale;
  const bodySize = responsiveSize(14, { min: 13, max: 18 }) * tokens.fontScale;
  const cardRadius = responsiveSize(16, { min: 12, max: 22 });
  const minTouchTarget = Math.max(
    tokens.targetSize,
    responsiveSize(44, { min: 44, max: 56 }),
  );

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
            style={{
              fontSize: bodySize,
              lineHeight: bodySize * Math.max(tokens.lineHeightScale, 1.5),
            }}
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
          {FILTER_OPTIONS.map((option) => {
            const selected = filter === option.value;
            return (
              <Pressable
                key={option.value}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                accessibilityLabel={t(option.label)}
                onPress={() => setFilter(option.value)}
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
          })}
        </View>

        <Text
          accessibilityLiveRegion="polite"
          className="text-zinc-600 dark:text-zinc-300"
          style={{
            fontSize: bodySize,
            lineHeight: bodySize * Math.max(tokens.lineHeightScale, 1.5),
          }}
        >
          {t("dishCatalog.resultsCount", { count: dishes.length })}
        </Text>

        {dishes.length === 0 ? (
          <Text
            className="text-zinc-600 dark:text-zinc-300"
            style={{
              fontSize: bodySize,
              lineHeight: bodySize * Math.max(tokens.lineHeightScale, 1.5),
            }}
          >
            {t("dishCatalog.emptyFilter")}
          </Text>
        ) : (
          <View style={{ gap: tokens.spacing.sm }}>
            {dishes.map((dish) => {
              const name = getDishCatalogName(dish, isArabic);
              const badgeKeys = dish.badgeCode
                ? getDishCatalogBadgeKeys(dish.badgeCode)
                : undefined;
              const badgeLabel = badgeKeys ? t(badgeKeys.label) : undefined;
              const badgeReason = badgeKeys ? t(badgeKeys.reason) : undefined;
              const accessibilityLabel =
                badgeLabel && badgeReason
                  ? t("dishCatalog.dishRowAccessibility", {
                      name,
                      badge: t("dishCatalog.badgeAccessibility", {
                        badge: badgeLabel,
                        reason: badgeReason,
                      }),
                    })
                  : name;
              return (
                <Pressable
                  key={dish.dishId}
                  accessibilityRole="button"
                  accessibilityLabel={accessibilityLabel}
                  onPress={() =>
                    router.push(
                      `/(auth)/(tabs)/(foods)/catalog/${dish.dishId}` as Href,
                    )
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
                    style={{
                      fontSize: bodySize,
                      lineHeight:
                        bodySize * Math.max(tokens.lineHeightScale, 1.5),
                    }}
                  >
                    {name}
                  </Text>
                  {badgeLabel && badgeReason ? (
                    <View
                      accessible
                      accessibilityLabel={t(
                        "dishCatalog.badgeAccessibility",
                        { badge: badgeLabel, reason: badgeReason },
                      )}
                      className="bg-amber-50 dark:bg-amber-950/50"
                      style={{
                        borderRadius: cardRadius,
                        gap: tokens.spacing.xs,
                        padding: tokens.spacing.md,
                      }}
                    >
                      <Text
                        className="font-semibold text-amber-900 dark:text-amber-100"
                        style={{
                          fontSize: bodySize,
                          lineHeight:
                            bodySize * Math.max(tokens.lineHeightScale, 1.5),
                        }}
                      >
                        {badgeLabel}
                      </Text>
                      <Text
                        className="text-amber-900 dark:text-amber-100"
                        style={{
                          fontSize: bodySize,
                          lineHeight:
                            bodySize * Math.max(tokens.lineHeightScale, 1.5),
                        }}
                      >
                        {badgeReason}
                      </Text>
                    </View>
                  ) : null}
                  {isArabic && dish.arabicNameStatus === "machine_draft" ? (
                    <Text
                      className="text-zinc-600 dark:text-zinc-300"
                      style={{
                        fontSize: bodySize,
                        lineHeight:
                          bodySize * Math.max(tokens.lineHeightScale, 1.5),
                      }}
                    >
                      {t("dishCatalog.arabicNameDraft")}
                    </Text>
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

export default DishCatalogScreen;
