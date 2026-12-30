import { memo, useCallback, useMemo, type ComponentProps, type RefObject } from "react";
import { Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { FlashList } from "@shopify/flash-list";
import LottieView from "lottie-react-native";
import { useTranslation } from "react-i18next";
import EmptyLottieGreen from "@/src/assets/animations/empty-green.json";
import FoodListItem from "@/src/components/FoodListItem";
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
};

const FoodsSectionHeader = memo(function FoodsSectionHeader({
  item,
  isRTL,
}: {
  item: SectionRow;
  isRTL: boolean;
}) {
  const { iconName, iconColor } = SECTION_VARIANT_STYLES[item.variant];

  return (
    <View
      className="px-3.5 pb-1.5 pt-3.5"
      style={{ direction: isRTL ? "rtl" : "ltr" }}
    >
      <View className="flex-row items-center gap-2">
        <Ionicons name={iconName} size={17} color={iconColor} />
        <Text
          className="flex-1 text-sm font-bold tracking-tight text-slate-900 dark:text-slate-100"
          style={{ textAlign: isRTL ? "right" : "left" }}
        >
          {item.title}
        </Text>
      </View>
      <Text
        className="mt-0.5 text-xs text-slate-500 dark:text-slate-400"
        style={{ textAlign: isRTL ? "right" : "left" }}
      >
        {item.subtitle}
      </Text>
    </View>
  );
});

const FoodsEmptyState = ({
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

  let messageKey = "foods.noResults";
  if (!isPreSearchMode && isError) {
    messageKey = "foods.fetchError";
  } else if (!isPreSearchMode && isLoading) {
    messageKey = "foods.loading";
  } else if (allCategoriesHidden) {
    messageKey = "foods.search.allHiddenHint";
  }

  return (
    <View className="flex-1 items-center justify-center px-6 py-6">
      <LottieView
        source={EmptyLottieGreen}
        autoPlay
        loop
        style={{ width: 220, height: 220 }}
        webStyle={{ width: 220, height: 220 }}
      />
      <Text className="text-center text-lg font-semibold text-gray-500 dark:text-gray-400">
        {t(messageKey)}
      </Text>
    </View>
  );
};

type FoodsListSectionProps = {
  flashListRef: RefObject<any>;
  data: FoodsListRow[];
  height: number;
  isRTL: boolean;
  isPreSearchMode: boolean;
  isError: boolean;
  isLoading: boolean;
  allCategoriesHidden: boolean;
  onEndReached: () => void;
};

const FoodsListSectionComponent = ({
  flashListRef,
  data,
  height,
  isRTL,
  isPreSearchMode,
  isError,
  isLoading,
  allCategoriesHidden,
  onEndReached,
}: FoodsListSectionProps) => {
  const keyExtractor = useCallback((row: FoodsListRow) => row.id, []);
  const getItemType = useCallback((row: FoodsListRow) => row.type, []);

  const renderListRow = useCallback(
    ({ item }: { item: FoodsListRow }) =>
      item.type === "section" ? (
        <FoodsSectionHeader item={item} isRTL={isRTL} />
      ) : (
        <FoodListItem food={item.food} frequency={item.frequency} />
      ),
    [isRTL],
  );

  const emptyListComponent = useMemo(
    () => (
      <FoodsEmptyState
        isPreSearchMode={isPreSearchMode}
        isError={isError}
        isLoading={isLoading}
        allCategoriesHidden={allCategoriesHidden}
      />
    ),
    [allCategoriesHidden, isError, isLoading, isPreSearchMode],
  );

  return (
    <View
      className="bg-slate-50/70 dark:bg-black"
      style={{ height, overflow: "hidden" }}
    >
      <FlashList
        ref={flashListRef}
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingTop: 4, paddingBottom: 24 }}
        data={data}
        keyExtractor={keyExtractor}
        getItemType={getItemType}
        renderItem={renderListRow}
        onEndReachedThreshold={0.4}
        onEndReached={onEndReached}
        ListEmptyComponent={emptyListComponent}
      />
    </View>
  );
};

export const FoodsListSection = memo(FoodsListSectionComponent);
FoodsListSection.displayName = "FoodsListSection";
