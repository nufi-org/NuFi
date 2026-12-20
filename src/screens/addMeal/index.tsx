import EmptyLottieGreen from "@/src/assets/animations/empty-green.json";
import FoodListItem from "@/src/components/FoodListItem";
import SearchBar from "@/src/components/SearchBar";
import useDebounce from "@/src/hooks/useDebounce";
import { getDateLocale } from "@/src/i18n/dateLocale";
import {
  Datum,
  FOOD_SEARCH_PAGE_SIZE,
  Food as FoodType,
  useFoodSearch,
} from "@/src/query/hooks/useFoodSearch";
import useInsertMeal from "@/src/query/hooks/useInsertMeal";
import {
  getPreSearchFoodGroups,
  subscribeFoodLogHistory,
} from "@/src/utils/foodSearchHistory";
import type { FoodToInsert } from "@/src/utils/services";
import type { MealTime as HomeMealTime } from "@/src/screens/home/types";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import {
  isCategoryRelevantForDrink,
  isFoodAllowedForDrinkSearch,
  resolveConfiguredMainMealSlots,
  resolveMealSlotLabel,
} from "@/src/utils/nutritionSystem";
import {
  FoodCategoryFilterOption,
  getAvailableFoodCategories,
  getStaticFoodCategories,
  getUsdaCategoryInfo,
  localizeFoodDisplayName,
  searchAllFoods,
} from "@/src/utils/usdaDatabase";
import { Ionicons } from "@expo/vector-icons";
import DateTimePicker from "@react-native-community/datetimepicker";
import { FlashList } from "@shopify/flash-list";
import { format } from "date-fns";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import LottieView from "lottie-react-native";
import { useColorScheme } from "nativewind";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Alert,
  AppState,
  Platform,
  Pressable,
  Text,
  TextInput as NativeTextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { SelectedFoodsList } from "./components/SelectedFoodsList";
import { SupplementEntrySection } from "./components/SupplementEntrySection";
import { MealTime } from "./constants";
import {
  addOrToggleMealFood,
  formatQuantityValue,
  getMealTimeMeta,
  QUANTITY_STEP,
  removeMealFood,
  SelectedMealFood,
  updateMealFoodQuantity,
} from "./selectionUtils";

const PAGE_SIZE = FOOD_SEARCH_PAGE_SIZE;

type FoodsListRow =
  | {
      type: "section";
      id: string;
      title: string;
      subtitle: string;
      variant: "contextual" | "history" | "popular" | "catalog";
    }
  | {
      type: "food";
      id: string;
      food: Datum;
      frequency?: number;
    };

const AddMeals = () => {
  const { t, i18n } = useTranslation();
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const isRTL = i18n.dir() === "rtl";

  const { mealTime, startDate } = useLocalSearchParams<{
    mealTime: MealTime;
    startDate: string;
    endDate: string;
  }>();

  const isSupplementCategory = mealTime === "supplements";
  const mealMeta = useMemo(() => getMealTimeMeta(mealTime), [mealTime]);
  const isDrinkMode = mealMeta.mealTime === "drink";
  const mealsPerDay = useNutritionSystemStore((s) => s.state.profile.mealsPerDay);
  const mainMealOrder = useNutritionSystemStore(
    (s) => s.state.profile.mainMealOrder,
  );
  const orderedMainSlots = useMemo(
    () => resolveConfiguredMainMealSlots(mealsPerDay, mainMealOrder),
    [mainMealOrder, mealsPerDay],
  );
  const flashListRef = useRef(null);

  const [searchTerm, setSearchTerm] = useState<string>("");
  const [selectedItems, setSelectedItems] = useState<SelectedMealFood[]>([]);
  const [selectedDate, setSelectedDate] = useState(() =>
    parseLocalDate(startDate),
  );
  const [dateText, setDateText] = useState(() =>
    format(parseLocalDate(startDate), "yyyy-MM-dd"),
  );
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [supplementSaveError, setSupplementSaveError] = useState<string | null>(
    null,
  );
  const [categories, setCategories] = useState<FoodCategoryFilterOption[]>(() =>
    getStaticFoodCategories(),
  );
  const [drinkFallbackPicks, setDrinkFallbackPicks] = useState<Datum[]>([]);
  const [excludedCategoryIds, setExcludedCategoryIds] = useState<number[]>([]);
  const [evaluatedNow, setEvaluatedNow] = useState<Date>(() => new Date());
  const [historyRevision, setHistoryRevision] = useState(0);

  useEffect(() => {
    if (isSupplementCategory) return;
    let active = true;
    void getAvailableFoodCategories().then(
      (loaded) => {
        if (active && loaded.length > 0) {
          setCategories(loaded);
        }
      },
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, [isSupplementCategory]);

  useEffect(() => {
    if (!isDrinkMode) return;
    let active = true;
    void searchAllFoods({
      searchTerm: "",
      categoryId: 14,
      page: 1,
      pageSize: 18,
      language: i18n.language,
    }).then(
      (res) => {
        if (!active) return;
        const mapped: Datum[] = res.data
          .filter((item) => isFoodAllowedForDrinkSearch(item))
          .map((item) => {
            const catInfo = getUsdaCategoryInfo(item.categoryId, i18n.language);
            return {
              id: item.id,
              name: localizeFoodDisplayName(item, i18n.language),
              name_en: item.name_en,
              name_ar: item.name_ar,
              carbohydrate: item.carbohydrate,
              protein: item.protein,
              fat: item.fat,
              energy: item.energy,
              image: item.image || "",
              categoryId: item.categoryId,
              category: catInfo.name,
              category_ar: catInfo.name_ar,
            };
          });
        setDrinkFallbackPicks(mapped);
      },
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, [i18n.language, isDrinkMode]);

  useEffect(() => {
    if (isSupplementCategory) return;
    const unsubscribeHistory = subscribeFoodLogHistory(() => {
      setEvaluatedNow(new Date());
      setHistoryRevision((prev) => prev + 1);
    });
    const appStateSubscription = AppState.addEventListener(
      "change",
      (nextState) => {
        if (nextState === "active") {
          setEvaluatedNow(new Date());
        }
      },
    );
    return () => {
      unsubscribeHistory();
      appStateSubscription.remove();
    };
  }, [isSupplementCategory]);

  useFocusEffect(
    useCallback(() => {
      if (isSupplementCategory) return;
      setEvaluatedNow(new Date());
      setHistoryRevision((prev) => prev + 1);
    }, [isSupplementCategory]),
  );

  const handleToggleCategory = useCallback((categoryId: number) => {
    setExcludedCategoryIds((prev) =>
      prev.includes(categoryId)
        ? prev.filter((id) => id !== categoryId)
        : [...prev, categoryId],
    );
  }, []);

  const handleSelectAllCategories = useCallback(() => {
    setExcludedCategoryIds([]);
  }, []);

  const debouncedSearchTerm = useDebounce(searchTerm, 250);
  const excludedKey = useMemo(
    () =>
      excludedCategoryIds
        .slice()
        .sort((a, b) => a - b)
        .join(","),
    [excludedCategoryIds],
  );
  const filterSignature = `${debouncedSearchTerm}::${excludedKey}::${mealMeta.mealTime}`;

  const [prevFilterSignature, setPrevFilterSignature] =
    useState(filterSignature);
  const [displayCount, setDisplayCount] = useState(PAGE_SIZE);

  if (filterSignature !== prevFilterSignature) {
    setPrevFilterSignature(filterSignature);
    setDisplayCount(PAGE_SIZE);
  }

  const isPreSearchMode =
    !isSupplementCategory &&
    (searchTerm.trim().length === 0 || debouncedSearchTerm.trim().length === 0);

  const {
    results,
    isLoading,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isError,
  } = useFoodSearch({
    searchTerm: debouncedSearchTerm,
    pageSize: PAGE_SIZE,
    excludedCategoryIds,
    mealTime: mealMeta.mealTime,
    enabled: !isSupplementCategory && !isPreSearchMode,
  });

  const visibleCategories = useMemo(
    () =>
      isDrinkMode
        ? categories.filter((c) => isCategoryRelevantForDrink(c.id))
        : categories,
    [categories, isDrinkMode],
  );

  const preSearchRows = useMemo<FoodsListRow[]>(() => {
    if (isSupplementCategory || !isPreSearchMode) {
      return [];
    }
    void historyRevision;
    const groups = getPreSearchFoodGroups({
      now: evaluatedNow,
      language: i18n.language,
      excludedCategoryIds,
      mealTime: mealMeta.mealTime,
    });

    const rows: FoodsListRow[] = [];

    if (groups.mode === "fallback") {
      if (isDrinkMode && drinkFallbackPicks.length > 0) {
        const excludedSet = new Set(excludedCategoryIds);
        const filteredDrinks = drinkFallbackPicks.filter(
          (food) =>
            food.categoryId === undefined || !excludedSet.has(food.categoryId),
        );
        if (filteredDrinks.length > 0) {
          rows.push({
            type: "section",
            id: "section-drink-popular",
            title: t(mealMeta.preSearchTitleKey),
            subtitle: t(mealMeta.preSearchSubtitleKey),
            variant: "contextual",
          });
          for (const food of filteredDrinks) {
            rows.push({
              type: "food",
              id: `drink-popular-${food.id}`,
              food,
            });
          }
          return rows;
        }
      }
      if (groups.fallback.length > 0) {
        rows.push({
          type: "section",
          id: "section-popular",
          title: t("foods.preSearch.popularTitle"),
          subtitle: t("foods.preSearch.popularSubtitle"),
          variant: "popular",
        });
        for (const food of groups.fallback) {
          rows.push({
            type: "food",
            id: `popular-${food.id}`,
            food,
          });
        }
      }
      return rows;
    }

    if (groups.group1.length > 0) {
      rows.push({
        type: "section",
        id: `section-contextual-${mealMeta.mealTime}`,
        title: t(mealMeta.preSearchTitleKey),
        subtitle: t(mealMeta.preSearchSubtitleKey),
        variant: "contextual",
      });
      for (const item of groups.group1) {
        rows.push({
          type: "food",
          id: `group1-${item.food.id}`,
          food: item.food,
          frequency: item.frequency,
        });
      }
    }

    if (groups.group2.length > 0) {
      rows.push({
        type: "section",
        id: "section-other-history",
        title: t("foods.preSearch.otherHistoryTitle"),
        subtitle: t("foods.preSearch.otherHistorySubtitle"),
        variant: "history",
      });
      for (const item of groups.group2) {
        rows.push({
          type: "food",
          id: `group2-${item.food.id}`,
          food: item.food,
          frequency: item.frequency,
        });
      }
    }

    return rows;
  }, [
    drinkFallbackPicks,
    evaluatedNow,
    excludedCategoryIds,
    historyRevision,
    i18n.language,
    isDrinkMode,
    isPreSearchMode,
    isSupplementCategory,
    mealMeta.mealTime,
    mealMeta.preSearchSubtitleKey,
    mealMeta.preSearchTitleKey,
    t,
  ]);

  const displayedSearchRows = useMemo<FoodsListRow[]>(() => {
    if (isSupplementCategory || isPreSearchMode) {
      return [];
    }
    const visibleFoods = results.slice(0, displayCount);
    const hasHistoryMatches = visibleFoods.some((food) => food.fromHistory);
    if (!hasHistoryMatches) {
      return visibleFoods.map((food) => ({
        type: "food",
        id: food.id,
        food,
        frequency: food.historyFrequency,
      }));
    }

    const rows: FoodsListRow[] = [];
    let addedHistoryHeader = false;
    let addedCatalogHeader = false;

    for (const food of visibleFoods) {
      if (food.fromHistory) {
        if (!addedHistoryHeader) {
          rows.push({
            type: "section",
            id: "section-search-history",
            title: t("foods.search.historySectionTitle"),
            subtitle: t("foods.search.historySectionSubtitle"),
            variant: "history",
          });
          addedHistoryHeader = true;
        }
      } else if (!addedCatalogHeader) {
        rows.push({
          type: "section",
          id: "section-search-catalog",
          title: t("foods.search.catalogSectionTitle"),
          subtitle: t("foods.search.catalogSectionSubtitle"),
          variant: "catalog",
        });
        addedCatalogHeader = true;
      }

      rows.push({
        type: "food",
        id: food.id,
        food,
        frequency: food.historyFrequency,
      });
    }

    return rows;
  }, [displayCount, isPreSearchMode, isSupplementCategory, results, t]);

  const listData = isPreSearchMode ? preSearchRows : displayedSearchRows;

  const handleEndReached = useCallback(() => {
    if (isPreSearchMode) {
      return;
    }
    if (displayCount < results.length) {
      setDisplayCount((prev) => Math.min(prev + PAGE_SIZE, results.length));
    } else if (hasNextPage && !isFetchingNextPage) {
      setDisplayCount((prev) => prev + PAGE_SIZE);
      void fetchNextPage();
    }
  }, [
    displayCount,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isPreSearchMode,
    results.length,
  ]);

  const { insertMeal, isPending, isSuccess, isError: isSaveError, error } =
    useInsertMeal({
      foods: selectedItems.map((entry) => ({
        id: entry.food.id,
        multiplier: entry.quantity,
      })),
      mealTime: isSupplementCategory ? "supplements" : mealMeta.mealTime,
      date: selectedDate,
    });

  useEffect(() => {
    if (isSuccess) {
      router.back();
    }
  }, [isSuccess]);

  useEffect(() => {
    if (isSaveError && error && !isSupplementCategory) {
      Alert.alert(t("home.addMeal.ERROR_TITLE"), error.message);
    }
  }, [error, isSaveError, isSupplementCategory, t]);

  const effectiveSupplementSaveError =
    supplementSaveError ??
    (isSupplementCategory && isSaveError && error
      ? error.message || t("home.addMeal.ERROR_SAVE_SUPPLEMENT")
      : null);

  const selectedQuantityMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const entry of selectedItems) {
      map.set(entry.food.id, entry.quantity);
    }
    return map;
  }, [selectedItems]);

  const handleFoodPress = useCallback(
    (food: FoodType) => {
      setSelectedItems((prev) => {
        const result = addOrToggleMealFood(prev, food);
        if (result.status === "limit") {
          Alert.alert(
            t("home.addMeal.FOOD_LIMIT_TITLE"),
            t("home.addMeal.FOOD_LIMIT_MESSAGE"),
          );
        }
        return result.items;
      });
    },
    [t],
  );

  const handleIncrementById = useCallback((foodId: string) => {
    setSelectedItems((prev) =>
      updateMealFoodQuantity(prev, foodId, QUANTITY_STEP),
    );
  }, []);

  const handleDecrementById = useCallback((foodId: string) => {
    setSelectedItems((prev) =>
      updateMealFoodQuantity(prev, foodId, -QUANTITY_STEP),
    );
  }, []);

  const handleIncrementFood = useCallback(
    (food: FoodType) => {
      handleIncrementById(food.id);
    },
    [handleIncrementById],
  );

  const handleDecrementFood = useCallback(
    (food: FoodType) => {
      handleDecrementById(food.id);
    },
    [handleDecrementById],
  );

  const handleRemoveFood = useCallback((foodId: string) => {
    setSelectedItems((prev) => removeMealFood(prev, foodId));
  }, []);

  const handleClearAll = useCallback(() => {
    setSelectedItems([]);
  }, []);

  const handleLongPress = useCallback(
    (food: FoodType) => {
      router.push({
        pathname: "/measurement",
        params: {
          food: food.id,
          mealTime: mealMeta.mealTime,
          startDate: format(selectedDate, "yyyy-MM-dd"),
        },
      });
    },
    [mealMeta.mealTime, selectedDate],
  );

  const handleSave = () => {
    if (Platform.OS === "web" && !isValidDateString(dateText)) {
      Alert.alert(t("home.addMeal.INVALID_DATE"));
      return;
    }
    if (selectedItems.length === 0) {
      Alert.alert(
        t("home.addMeal.SELECT_FOOD_TITLE"),
        t("home.addMeal.SELECT_FOOD_MESSAGE"),
      );
      return;
    }
    if (isPending) {
      return;
    }
    insertMeal();
  };

  const handleSaveSupplements = useCallback(
    (supplementFoods: FoodToInsert[]) => {
      if (isPending) return;
      setSupplementSaveError(null);
      insertMeal({
        foods: supplementFoods,
        mealTime: "supplements",
        date: selectedDate,
      });
    },
    [insertMeal, isPending, selectedDate],
  );

  const allCategoriesHidden =
    visibleCategories.length > 0 &&
    excludedCategoryIds.length >= visibleCategories.length;

  const formattedDateChip = useMemo(() => {
    try {
      return format(selectedDate, "MMM d", {
        locale: getDateLocale(i18n.language),
      });
    } catch {
      return format(selectedDate, "yyyy-MM-dd");
    }
  }, [i18n.language, selectedDate]);

  const keyExtractor = useCallback((row: FoodsListRow) => row.id, []);
  const getItemType = useCallback((row: FoodsListRow) => row.type, []);

  const renderListRow = useCallback(
    ({ item }: { item: FoodsListRow }) => {
      if (item.type === "section") {
        const iconName =
          item.variant === "contextual"
            ? mealMeta.iconName
            : item.variant === "history"
              ? "restaurant-outline"
              : item.variant === "catalog"
                ? "library-outline"
                : "flame-outline";
        const iconColor =
          item.variant === "contextual"
            ? mealMeta.accentColor
            : item.variant === "history"
              ? "#059669"
              : item.variant === "catalog"
                ? "#64748B"
                : "#F59E0B";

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
      }

      const selectedQty = selectedQuantityMap.get(item.food.id);
      const quantityDisplay =
        selectedQty !== undefined
          ? t("home.addMeal.SERVING_MULTIPLIER", {
              qty: formatQuantityValue(selectedQty),
              grams: Math.round(selectedQty * 100),
            })
          : undefined;

      return (
        <FoodListItem
          food={item.food}
          frequency={item.frequency}
          onPress={handleFoodPress}
          onLongPress={handleLongPress}
          selectedQuantity={selectedQty}
          quantityDisplay={quantityDisplay}
          onIncrementQuantity={handleIncrementFood}
          onDecrementQuantity={handleDecrementFood}
        />
      );
    },
    [
      handleDecrementFood,
      handleFoodPress,
      handleIncrementFood,
      handleLongPress,
      isRTL,
      mealMeta.accentColor,
      mealMeta.iconName,
      selectedQuantityMap,
      t,
    ],
  );

  const emptyListComponent = useMemo(
    () => (
      <View className="flex-1 items-center justify-center px-6 py-6">
        <LottieView
          source={EmptyLottieGreen}
          autoPlay
          loop
          style={{ width: 220, height: 220 }}
          webStyle={{ width: 220, height: 220 }}
        />
        <Text className="text-center text-lg font-semibold text-gray-500 dark:text-gray-400">
          {!isPreSearchMode && isError
            ? t("foods.fetchError")
            : !isPreSearchMode && isLoading
              ? t("foods.loading")
              : allCategoriesHidden
                ? t("foods.search.allHiddenHint")
                : t("foods.noResults")}
        </Text>
      </View>
    ),
    [allCategoriesHidden, isError, isLoading, isPreSearchMode, t],
  );

  // Preserve the existing Supplements entry experience untouched
  if (isSupplementCategory) {
    const dateFieldLabel = t("home.addMeal.SUPPLEMENT_DATE");
    const supplementHeaderText = `${t("home.addMeal.ADD_SUPPLEMENT_HEADER")} / ${t("Meals.SUPPLEMENTS")}`;
    return (
      <View style={{ flex: 1 }} className="bg-white dark:bg-black">
        <View style={{ flex: 1 }} className="flex-col gap-2 p-4">
          <Text className="text-xl font-semibold text-gray-900 dark:text-gray-100">
            {supplementHeaderText}
          </Text>

          <View className="gap-2">
            <Text className="font-medium text-gray-700 dark:text-gray-200">
              {dateFieldLabel}
            </Text>
            {Platform.OS === "web" ? (
              <NativeTextInput
                accessibilityLabel={dateFieldLabel}
                value={dateText}
                onChangeText={(text) => {
                  setDateText(text);
                  const parsed = parseLocalDate(text);
                  if (isValidDateString(text)) {
                    setSelectedDate(parsed);
                  }
                }}
                placeholder="YYYY-MM-DD"
                className="rounded-lg border border-gray-300 p-3 text-black dark:border-gray-700 dark:text-white"
              />
            ) : (
              <>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setShowDatePicker((visible) => !visible)}
                  className="rounded-lg border border-gray-300 p-3 dark:border-gray-700"
                >
                  <Text className="text-black dark:text-white">
                    {format(selectedDate, "PPP", {
                      locale: getDateLocale(i18n.language),
                    })}
                  </Text>
                </Pressable>
                {showDatePicker && (
                  <DateTimePicker
                    value={selectedDate}
                    mode="date"
                    maximumDate={new Date()}
                    display={Platform.OS === "ios" ? "spinner" : "default"}
                    onChange={(_, date) => {
                      if (date) {
                        const localDate = new Date(
                          date.getFullYear(),
                          date.getMonth(),
                          date.getDate(),
                        );
                        setSelectedDate(localDate);
                        setDateText(format(localDate, "yyyy-MM-dd"));
                      }
                      if (Platform.OS === "android") {
                        setShowDatePicker(false);
                      }
                    }}
                  />
                )}
              </>
            )}
            {Platform.OS === "web" &&
              dateText.length > 0 &&
              !isValidDateString(dateText) && (
                <Text className="text-sm text-red-600">
                  {t("home.addMeal.INVALID_DATE")}
                </Text>
              )}
          </View>

          <SupplementEntrySection
            dateValid={Platform.OS !== "web" || isValidDateString(dateText)}
            isSaving={isPending}
            saveErrorMessage={effectiveSupplementSaveError}
            onInvalidDate={() =>
              setSupplementSaveError(t("home.addMeal.INVALID_DATE"))
            }
            onSave={handleSaveSupplements}
          />
        </View>
      </View>
    );
  }

  const mealLabelEmoji = resolveMealSlotLabel({
    mealTime: mealMeta.mealTime as unknown as HomeMealTime,
    orderedMainSlots,
    t,
    variant: "full",
  });
  const mealShortName = resolveMealSlotLabel({
    mealTime: mealMeta.mealTime as unknown as HomeMealTime,
    orderedMainSlots,
    t,
    variant: "short",
  });

  return (
    <SafeAreaView
      edges={["top"]}
      className="flex-1 bg-white dark:bg-black"
    >
      <View className="flex-1 bg-white dark:bg-black">
        {/* Compact meal target indicator + collapsible date chip */}
        <View
          testID="add-meal-context-bar"
          className="flex-row items-center justify-between gap-2 px-3 pb-1 pt-2"
          style={{ direction: isRTL ? "rtl" : "ltr" }}
        >
          <View
            className={`min-w-0 shrink flex-row items-center gap-1.5 rounded-full border px-2.5 py-1 ${mealMeta.badgeBgClass} ${mealMeta.badgeBorderClass}`}
          >
            <Ionicons
              name={mealMeta.iconName}
              size={14}
              color={mealMeta.accentColor}
            />
            <Text
              numberOfLines={1}
              className={`shrink text-xs font-bold ${mealMeta.badgeTextClass}`}
            >
              {t("home.addMeal.ADDING_TO_MEAL", { meal: mealLabelEmoji })}
            </Text>
          </View>

          <Pressable
            testID="add-meal-date-toggle"
            accessibilityRole="button"
            accessibilityLabel={t("home.addMeal.CHANGE_DATE")}
            onPress={() => setShowDatePicker((visible) => !visible)}
            className="shrink-0 flex-row items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 dark:border-zinc-700 dark:bg-zinc-900"
          >
            <Ionicons
              name="calendar-outline"
              size={13}
              color={isDark ? "#CBD5E1" : "#475569"}
            />
            <Text
              className="text-xs font-semibold text-slate-700 dark:text-slate-200"
              style={{ fontVariant: ["tabular-nums"] }}
            >
              {formattedDateChip}
            </Text>
          </Pressable>
        </View>

        {/* Inline date editor shown only when the user taps the date chip */}
        {showDatePicker ? (
          <View
            className="px-3 pb-2"
            style={{ direction: isRTL ? "rtl" : "ltr" }}
          >
            {Platform.OS === "web" ? (
              <View className="gap-1">
                <NativeTextInput
                  testID="add-meal-date-input"
                  accessibilityLabel={t("home.addMeal.MEAL_DATE")}
                  value={dateText}
                  onChangeText={(text) => {
                    setDateText(text);
                    const parsed = parseLocalDate(text);
                    if (isValidDateString(text)) {
                      setSelectedDate(parsed);
                    }
                  }}
                  placeholder="YYYY-MM-DD"
                  placeholderTextColor={isDark ? "#6B7280" : "#9CA3AF"}
                  className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-slate-100"
                />
                {dateText.length > 0 && !isValidDateString(dateText) ? (
                  <Text className="text-xs text-red-600">
                    {t("home.addMeal.INVALID_DATE")}
                  </Text>
                ) : null}
              </View>
            ) : (
              <DateTimePicker
                value={selectedDate}
                mode="date"
                maximumDate={new Date()}
                display={Platform.OS === "ios" ? "spinner" : "default"}
                onChange={(_, date) => {
                  if (date) {
                    const localDate = new Date(
                      date.getFullYear(),
                      date.getMonth(),
                      date.getDate(),
                    );
                    setSelectedDate(localDate);
                    setDateText(format(localDate, "yyyy-MM-dd"));
                  }
                  if (Platform.OS === "android") {
                    setShowDatePicker(false);
                  }
                }}
              />
            )}
          </View>
        ) : null}

        {/* Exact FoodsScreen SearchBar (search, clear, category filter, camera scan) */}
        <SearchBar
          value={searchTerm}
          onChangeText={setSearchTerm}
          categories={visibleCategories}
          excludedCategoryIds={excludedCategoryIds}
          onToggleCategory={handleToggleCategory}
          onSelectAllCategories={handleSelectAllCategories}
          onClearAllCategories={() =>
            setExcludedCategoryIds(visibleCategories.map((c) => c.id))
          }
        />

        {/* Exact FoodsScreen FlashList surface with FoodListItem cards */}
        <View className="flex-1 bg-slate-50/70 dark:bg-black" style={{ overflow: "hidden" }}>
          <FlashList
            ref={flashListRef}
            style={{ flex: 1 }}
            contentContainerStyle={{
              paddingTop: 4,
              paddingBottom: selectedItems.length > 0 ? 96 : 28,
            }}
            data={listData}
            keyExtractor={keyExtractor}
            getItemType={getItemType}
            renderItem={renderListRow}
            onEndReachedThreshold={0.4}
            onEndReached={handleEndReached}
            ListEmptyComponent={emptyListComponent}
          />
        </View>

        {/* Compact floating selection summary button + quick-save button */}
        <SelectedFoodsList
          selectedItems={selectedItems}
          mealMeta={mealMeta}
          mealLabelOverride={mealLabelEmoji}
          shortLabelOverride={mealShortName}
          dateLabel={formattedDateChip}
          isSaving={isPending}
          onIncrementQuantity={handleIncrementById}
          onDecrementQuantity={handleDecrementById}
          onRemoveFood={handleRemoveFood}
          onClearAll={handleClearAll}
          onSave={handleSave}
        />
      </View>
    </SafeAreaView>
  );
};

function isValidDateString(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [year, month, day] = value.split("-").map(Number);
  const parsed = new Date(year, month - 1, day);
  return (
    parsed.getFullYear() === year &&
    parsed.getMonth() === month - 1 &&
    parsed.getDate() === day &&
    parsed <= new Date()
  );
}

function parseLocalDate(value?: string | string[]) {
  const dateValue = Array.isArray(value) ? value[0] : value;
  if (dateValue && isValidDateString(dateValue)) {
    const [year, month, day] = dateValue.split("-").map(Number);
    return new Date(year, month - 1, day);
  }
  const today = new Date();
  return new Date(today.getFullYear(), today.getMonth(), today.getDate());
}

export default AddMeals;
