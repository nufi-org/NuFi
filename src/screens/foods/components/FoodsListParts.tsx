import { memo, type ComponentProps } from "react";
import { Pressable, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import LottieView from "lottie-react-native";
import { useRouter, type Href } from "expo-router";
import { useTranslation } from "react-i18next";
import EmptyLottieGreen from "@/src/assets/animations/empty-green.json";
import FoodListItem from "@/src/components/FoodListItem";
import { useModeTokens } from "@/src/modes/useModeTokens";
import { useProportionalScale } from "@/src/utils/scaling";
import { getDishCatalogName } from "@/src/utils/dishCatalog/catalogData";
import type { FoodsListRow } from "../useFoodsScreenState";

type SectionRow = Extract<FoodsListRow, { type: "section" }>;

const SECTION_VARIANT_STYLES: Record<
  SectionRow["variant"],
  { iconName: ComponentProps<typeof Ionicons>["name"]; iconColor: string }
> = {
  contextual: { iconName: "time-outline", iconColor: "#10B981" },
  history: { iconName: "restaurant-outline", iconColor: "#059669" },
  catalog: { iconName: "library-outline", iconColor: "#64748B" },
  popular: { iconName: "flame-outline", iconColor: "#F59E0B" },
  review: { iconName: "alert-circle-outline", iconColor: "#D97706" },
};

const LOADING_PLACEHOLDER_ROWS = [0, 1, 2, 3, 4];

export const FoodsSectionHeader = memo(function FoodsSectionHeader({
  item,
  isRTL,
}: {
  item: SectionRow;
  isRTL: boolean;
}) {
  const { iconName, iconColor } = SECTION_VARIANT_STYLES[item.variant];
  const tokens = useModeTokens();
  const list = tokens.surfaces.contentList;
  const titleSize = Math.round(14 * tokens.fontScale);
  const subtitleSize = Math.round(12 * tokens.fontScale);

  return (
    <View
      style={{
        direction: isRTL ? "rtl" : "ltr",
        paddingHorizontal: 14,
        paddingTop: list.sectionPaddingTop,
        paddingBottom: list.sectionPaddingBottom,
      }}
    >
      <View className="flex-row items-center gap-2">
        <Ionicons name={iconName} size={17} color={iconColor} />
        <Text
          className="flex-1 font-bold tracking-tight text-slate-900 dark:text-slate-100"
          style={{
            textAlign: isRTL ? "right" : "left",
            fontSize: titleSize,
            lineHeight: Math.round(titleSize * tokens.lineHeightScale),
          }}
        >
          {item.title}
        </Text>
      </View>
      <Text
        className="mt-0.5 text-slate-500 dark:text-slate-400"
        style={{
          textAlign: isRTL ? "right" : "left",
          fontSize: subtitleSize,
          lineHeight: Math.round(subtitleSize * tokens.lineHeightScale),
        }}
      >
        {item.subtitle}
      </Text>
    </View>
  );
});

export const FoodsListRowView = memo(function FoodsListRowView({
  row,
  isRTL,
}: {
  row: FoodsListRow;
  isRTL: boolean;
}) {
  if (row.type === "section") {
    return <FoodsSectionHeader item={row} isRTL={isRTL} />;
  }
  if (row.type === "dish") {
    return <ReviewDishRow dish={row.dish} isRTL={isRTL} />;
  }
  return <FoodListItem food={row.food} frequency={row.frequency} />;
});
FoodsListRowView.displayName = "FoodsListRowView";

const ReviewDishRow = memo(function ReviewDishRow({
  dish,
  isRTL,
}: {
  dish: Extract<FoodsListRow, { type: "dish" }>["dish"];
  isRTL: boolean;
}) {
  const router = useRouter();
  const { t, i18n } = useTranslation();
  const tokens = useModeTokens();
  const { responsiveSize } = useProportionalScale();
  const isArabic =
    i18n.resolvedLanguage?.startsWith("ar") ?? i18n.language.startsWith("ar");
  const name = getDishCatalogName(dish, isArabic);
  const badgeLabel = t("dishCatalog.filters.underReview");
  const fontSize = responsiveSize(15, { min: 14, max: 19 }) * tokens.fontScale;
  const badgeFontSize =
    responsiveSize(11, { min: 10, max: 14 }) * tokens.fontScale;
  const minTouchTarget = Math.max(
    tokens.targetSize,
    responsiveSize(44, { min: 44, max: 56 }),
  );

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("dishCatalog.dishRowAccessibility", {
        name,
        badge: badgeLabel,
      })}
      onPress={() =>
        router.push(
          `/(auth)/(tabs)/(foods)/catalog/${dish.dishId}` as Href,
        )
      }
      className="mx-3 mb-2 rounded-2xl border border-amber-200 bg-white px-3.5 py-3 dark:border-amber-900 dark:bg-zinc-900"
      style={{
        direction: isRTL ? "rtl" : "ltr",
        minHeight: minTouchTarget,
      }}
      testID={`foods-review-dish-${dish.dishId}`}
    >
      <View className="items-start gap-1.5">
        <View className="rounded-full bg-amber-50 px-2 py-0.5 dark:bg-amber-950/60">
          <Text
            className="font-semibold text-amber-800 dark:text-amber-200"
            style={{
              fontSize: badgeFontSize,
              lineHeight: badgeFontSize * Math.max(tokens.lineHeightScale, 1.5),
            }}
          >
            {badgeLabel}
          </Text>
        </View>
        <Text
          className="font-bold text-slate-900 dark:text-slate-100"
          style={{
            fontSize,
            lineHeight: fontSize * Math.max(tokens.lineHeightScale, 1.5),
            textAlign: isRTL ? "right" : "left",
          }}
        >
          {name}
        </Text>
      </View>
    </Pressable>
  );
});

const FoodsLoadingSkeleton = () => {
  const { t } = useTranslation();
  const { responsiveSize } = useProportionalScale();
  const tokens = useModeTokens();
  const thumbSize = responsiveSize(
    46 * tokens.surfaces.itemCard.thumbScale,
    { min: 38, max: 60 },
  );
  const rowHeight = tokens.surfaces.contentList.skeletonRowHeight;

  return (
    <View
      testID="foods-loading-skeleton"
      accessibilityLabel={t("foods.loading")}
      className="w-full pt-1"
    >
      {LOADING_PLACEHOLDER_ROWS.map((row) => (
        <View key={row} className="w-full px-3 py-1.5" style={{ height: rowHeight }}>
          <View className="flex-1 rounded-2xl border border-slate-200/80 bg-white px-3.5 py-3 dark:border-zinc-800 dark:bg-zinc-900">
            <View className="flex-row items-start gap-3">
              <View
                className="rounded-xl bg-slate-200 dark:bg-zinc-800"
                style={{ width: thumbSize, height: thumbSize }}
              />
              <View className="flex-1 gap-2 pt-1">
                <View className="h-3.5 w-2/3 rounded-full bg-slate-200 dark:bg-zinc-800" />
                <View className="h-2.5 w-1/2 rounded-full bg-slate-100 dark:bg-zinc-800/70" />
              </View>
              <View className="items-end gap-1.5 pt-0.5">
                <View className="h-4 w-10 rounded-full bg-slate-200 dark:bg-zinc-800" />
                <View className="h-2.5 w-7 rounded-full bg-slate-100 dark:bg-zinc-800/70" />
              </View>
            </View>
            <View className="mt-3 h-1 w-full rounded-full bg-slate-200 dark:bg-zinc-800" />
            <View className="mt-2 h-2.5 w-3/4 rounded-full bg-slate-100 dark:bg-zinc-800/70" />
          </View>
        </View>
      ))}
    </View>
  );
};

export const FoodsEmptyState = ({
  isPreSearchMode,
  isError,
  isLoading,
  allCategoriesHidden,
}: {
  isPreSearchMode: boolean;
  isError: boolean;
  isLoading: boolean;
  allCategoriesHidden: boolean;
}) => {
  const { t } = useTranslation();
  const tokens = useModeTokens();

  if (!isPreSearchMode && isLoading) {
    return <FoodsLoadingSkeleton />;
  }

  let messageKey = "foods.noResults";
  if (!isPreSearchMode && isError) {
    messageKey = "foods.fetchError";
  } else if (allCategoriesHidden) {
    messageKey = "foods.search.allHiddenHint";
  }

  return (
    <View className="flex-1 items-center justify-center px-6 py-6">
      <LottieView
        source={EmptyLottieGreen}
        autoPlay={!tokens.reducedMotion}
        loop={!tokens.reducedMotion}
        style={{ width: 220, height: 220 }}
        webStyle={{ width: 220, height: 220 }}
      />
      <Text className="text-center text-lg font-semibold text-gray-500 dark:text-gray-400">
        {t(messageKey)}
      </Text>
    </View>
  );
};
