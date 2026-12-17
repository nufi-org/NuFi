import { translateText } from "@/src/i18n";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Platform,
  Pressable,
  Text,
  TextInput as NativeTextInput,
  View,
} from "react-native";
import { FlashList } from "@shopify/flash-list";
import { router, useLocalSearchParams } from "expo-router";
import DateTimePicker from "@react-native-community/datetimepicker";
import { format } from "date-fns";
import { useTranslation } from "react-i18next";
import { getDateLocale } from "@/src/i18n/dateLocale";
import TextInput from "@/src/components/TextInput";
import useDebounce from "@/src/hooks/useDebounce";
import {
  FOOD_SEARCH_PAGE_SIZE,
  Food as FoodType,
  useFoodSearch,
} from "@/src/query/hooks/useFoodSearch";
import useInsertMeal from "@/src/query/hooks/useInsertMeal";
import { Food } from "./components/Food";
import { SkeletonItem } from "./components/SkeletonItem";
import { SelectedFoodsList } from "./components/SelectedFoodsList";
import { SupplementEntrySection } from "./components/SupplementEntrySection";
import { MealTime } from "./constants";
import type { FoodToInsert } from "@/src/utils/services";

const PAGE_SIZE = FOOD_SEARCH_PAGE_SIZE;

const AddMeals = () => {
  const { t, i18n } = useTranslation();
  const { mealTime, startDate } = useLocalSearchParams<{
    mealTime: MealTime;
    startDate: string;
    endDate: string;
  }>();

  const isSupplementCategory = mealTime === "supplements";
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [selectedFoods, setSelectedFoods] = useState<FoodType[]>([]);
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

  const debouncedSearchTerm = useDebounce(searchTerm, 250);
  const [prevSearchTerm, setPrevSearchTerm] = useState(debouncedSearchTerm);
  const [displayCount, setDisplayCount] = useState(PAGE_SIZE);

  if (debouncedSearchTerm !== prevSearchTerm) {
    setPrevSearchTerm(debouncedSearchTerm);
    setDisplayCount(PAGE_SIZE);
  }

  const {
    results,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isLoading,
  } = useFoodSearch({
    searchTerm: debouncedSearchTerm,
    pageSize: PAGE_SIZE,
    mealTime,
  });

  const displayedResults = useMemo(
    () => results.slice(0, displayCount),
    [results, displayCount],
  );

  const handleEndReached = useCallback(() => {
    if (displayCount < results.length) {
      setDisplayCount((prev) => Math.min(prev + PAGE_SIZE, results.length));
    } else if (hasNextPage && !isFetchingNextPage) {
      setDisplayCount((prev) => prev + PAGE_SIZE);
      void fetchNextPage();
    }
  }, [
    displayCount,
    results.length,
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
  ]);

  const { insertMeal, isPending, isSuccess, isError, error } = useInsertMeal({
    foods: selectedFoods.map((food) => ({
      id: food.id,
      multiplier: 1,
    })),
    mealTime: mealTime as string,
    date: selectedDate,
  });

  useEffect(() => {
    if (isSuccess) {
      router.back();
    }
  }, [isSuccess]);

  useEffect(() => {
    if (isError && error && !isSupplementCategory) {
      Alert.alert(t("home.addMeal.ERROR_TITLE"), error.message);
    }
  }, [error, isError, isSupplementCategory, t]);

  const effectiveSupplementSaveError =
    supplementSaveError ??
    (isSupplementCategory && isError && error
      ? error.message || t("home.addMeal.ERROR_SAVE_SUPPLEMENT")
      : null);

  const handleRemoveFood = useCallback((foodId: string) => {
    setSelectedFoods((foods) => foods.filter((f) => f.id !== foodId));
  }, []);

  const handleFoodPress = useCallback(
    (food: FoodType) => {
      setSelectedFoods((foods) => {
        // Prevent adding more than 3 foods
        if (foods.length >= 3) {
          Alert.alert(
            t("home.addMeal.FOOD_LIMIT_TITLE"),
            t("home.addMeal.FOOD_LIMIT_MESSAGE"),
          );
          return foods;
        }

        if (foods.some((f) => f.id === food.id)) {
          return foods;
        }
        return [...foods, food];
      });
    },
    [t],
  );

  const handleLongPress = useCallback(
    (food: FoodType) => {
      router.push({
        pathname: "/measurement",
        params: {
          food: food.id,
          mealTime: mealTime,
          startDate: format(selectedDate, "yyyy-MM-dd"),
        },
      });
    },
    [mealTime, selectedDate],
  );

  const keyExtractor = useCallback((food: FoodType) => food.id, []);
  const renderFoodItem = useCallback(
    ({ item }: { item: FoodType }) => (
      <Food
        food={item}
        onSelectedFood={handleFoodPress}
        onLongPress={handleLongPress}
      />
    ),
    [handleFoodPress, handleLongPress],
  );
  const emptyListComponent = useMemo(
    () => (
      <View className="flex-1 items-center justify-center gap-2 p-2">
        <Text className="text-lg font-semibold text-gray-500 dark:text-gray-400">
          {t("home.addMeal.NO_RESULTS")}
        </Text>
      </View>
    ),
    [t],
  );

  const handleSave = () => {
    if (Platform.OS === "web" && !isValidDateString(dateText)) {
      Alert.alert(t("home.addMeal.INVALID_DATE"));
      return;
    }
    if (selectedFoods.length === 0) {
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

  const dateFieldLabel = isSupplementCategory
    ? t("home.addMeal.SUPPLEMENT_DATE")
    : t("home.addMeal.MEAL_DATE");

  return (
    <View style={{ flex: 1 }} className="bg-white dark:bg-black">
      <View style={{ flex: 1 }} className="flex-col gap-2 p-4">
        <Text className="text-xl font-semibold text-gray-900 dark:text-gray-100">
          {isSupplementCategory
            ? t("home.addMeal.ADD_SUPPLEMENT_HEADER")
            : t("home.addMeal.HEADER_TITLE")}
          {translateText(" /")}
          {translateText(" ")}
          {t(`Meals.${(mealTime ?? "breakfast").toUpperCase()}`)}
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

        {isSupplementCategory ? (
          <SupplementEntrySection
            dateValid={Platform.OS !== "web" || isValidDateString(dateText)}
            isSaving={isPending}
            saveErrorMessage={effectiveSupplementSaveError}
            onInvalidDate={() =>
              setSupplementSaveError(t("home.addMeal.INVALID_DATE"))
            }
            onSave={handleSaveSupplements}
          />
        ) : (
          <>
            <SelectedFoodsList
              selectedFoods={selectedFoods}
              onRemoveFood={handleRemoveFood}
              onSave={handleSave}
            />

            <TextInput
              placeholder={t("home.addMeal.SEARCH_FOOD")}
              keyboardType="default"
              value={searchTerm}
              onChangeText={setSearchTerm}
              icon={isLoading ? "autorenew" : "search"}
            />

            <View style={{ flex: 1, minHeight: 260, overflow: "hidden" }}>
              {isLoading && displayedResults.length === 0 ? (
                <View className="flex-1 opacity-50">
                  {[0, 1, 2, 3, 4].map((i) => (
                    <SkeletonItem key={i} />
                  ))}
                </View>
              ) : (
                <FlashList
                  style={{ flex: 1 }}
                  bounces={true}
                  data={displayedResults}
                  keyExtractor={keyExtractor}
                  renderItem={renderFoodItem}
                  showsVerticalScrollIndicator={false}
                  onEndReachedThreshold={0.4}
                  onEndReached={handleEndReached}
                  ListEmptyComponent={emptyListComponent}
                />
              )}
            </View>
          </>
        )}
      </View>
    </View>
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
