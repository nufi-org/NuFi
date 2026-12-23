import { ConsumedAtChip } from "@/src/components/ConsumedAtChip";
import useDebounce from "@/src/hooks/useDebounce";
import { Datum, useFoodSearch } from "@/src/query/hooks/useFoodSearch";
import { Food, MealTime } from "@/src/screens/home/types";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import { parseValidDate } from "@/src/utils/consumedAt";
import { resolveLocalizedMealFood } from "@/src/utils/localizeMealFood";
import {
  classifySemanticTag,
  resolveConfiguredMainMealSlots,
  resolveMealSlotLabel,
} from "@/src/utils/nutritionSystem";
import { useProportionalScale } from "@/src/utils/scaling";
import { FoodToInsert } from "@/src/utils/services";
import { localizeFoodDisplayName } from "@/src/utils/usdaDatabase";
import { Ionicons } from "@expo/vector-icons";
import { useColorScheme } from "nativewind";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";

export type EditableMealItem = Food & {
  mealTime: MealTime;
};

type EditMealItemModalProps = {
  visible: boolean;
  item: EditableMealItem | null;
  dateLabel: string;
  isPending: boolean;
  initialConfirmDelete?: boolean;
  onClose: () => void;
  onSave: (payload: {
    multiplier: number;
    mealTime: MealTime;
    consumedAt: Date;
  }) => Promise<void>;
  onReplace: (payload: {
    replacementFood: FoodToInsert;
    targetMealTime: MealTime;
  }) => Promise<void>;
  onDelete: () => Promise<void>;
};

const QUICK_QUANTITIES = [0.5, 1, 1.5, 2] as const;

const formatMultiplierText = (value: number): string => {
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
};

export const EditMealItemModal = (props: EditMealItemModalProps) => {
  if (!props.visible || !props.item) {
    return null;
  }
  const contentKey = `${props.item.storedMealId ?? props.item.id}-${props.item.storedFoodIndex ?? 0}-${props.initialConfirmDelete ? "del" : "edit"}`;
  return <EditMealItemModalContent key={contentKey} {...props} item={props.item} />;
};

const EditMealItemModalContent = ({
  visible,
  item,
  dateLabel,
  isPending,
  initialConfirmDelete = false,
  onClose,
  onSave,
  onReplace,
  onDelete,
}: Omit<EditMealItemModalProps, "item"> & { item: EditableMealItem }) => {
  const { t, i18n } = useTranslation();
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const isRTL = i18n.dir() === "rtl";
  const { responsiveSize } = useProportionalScale();
  const profile = useNutritionSystemStore((s) => s.state.profile);

  const orderedMainSlots = useMemo(
    () =>
      resolveConfiguredMainMealSlots(
        profile.mealsPerDay,
        profile.mainMealOrder,
      ),
    [profile.mainMealOrder, profile.mealsPerDay],
  );

  const mealTypeOptions = useMemo<MealTime[]>(() => {
    const options: MealTime[] = [...orderedMainSlots];
    const pushUnique = (slot: MealTime) => {
      if (!options.includes(slot)) {
        options.push(slot);
      }
    };

    if (!options.includes(item.mealTime) && (
      item.mealTime === MealTime.Breakfast ||
      item.mealTime === MealTime.Lunch ||
      item.mealTime === MealTime.Dinner ||
      item.mealTime === MealTime.Meal4 ||
      item.mealTime === MealTime.Meal5 ||
      item.mealTime === MealTime.Meal6
    )) {
      pushUnique(item.mealTime);
    }

    pushUnique(MealTime.Snack);

    if (profile.doesExercise && profile.showWorkoutMeals) {
      pushUnique(MealTime.PreWorkout);
      pushUnique(MealTime.PostWorkout);
    } else if (
      item.mealTime === MealTime.PreWorkout ||
      item.mealTime === MealTime.PostWorkout
    ) {
      pushUnique(item.mealTime);
    }

    pushUnique(MealTime.Drink);

    if (item.mealTime === MealTime.QuickMeal) {
      pushUnique(MealTime.QuickMeal);
    }

    if (
      profile.takesSupplements ||
      item.mealTime === MealTime.Supplements
    ) {
      pushUnique(MealTime.Supplements);
    }

    return options;
  }, [
    item.mealTime,
    orderedMainSlots,
    profile.doesExercise,
    profile.showWorkoutMeals,
    profile.takesSupplements,
  ]);

  const initialQty =
    typeof item.multiplier === "number" &&
    Number.isFinite(item.multiplier) &&
    item.multiplier > 0
      ? item.multiplier
      : 1;

  const initialConsumedAt = useMemo(() => {
    return (
      parseValidDate(item.consumedAt) ??
      parseValidDate(item.loggedAt) ??
      parseValidDate(item.loggedDay) ??
      new Date()
    );
  }, [item.consumedAt, item.loggedAt, item.loggedDay]);

  const [mode, setMode] = useState<"edit" | "replace">("edit");
  const [qtyInput, setQtyInput] = useState(() =>
    formatMultiplierText(initialQty),
  );
  const [draftMealTime, setDraftMealTime] = useState<MealTime>(item.mealTime);
  const [draftConsumedAt, setDraftConsumedAt] = useState<Date>(
    () => initialConsumedAt,
  );
  const [searchTerm, setSearchTerm] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(
    Boolean(initialConfirmDelete),
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const debouncedSearch = useDebounce(searchTerm, 220);

  const parsedQty = useMemo(() => {
    const normalized = qtyInput.replace(",", ".").trim();
    if (!normalized) return NaN;
    return Number(normalized);
  }, [qtyInput]);

  const isValidQty =
    Number.isFinite(parsedQty) && parsedQty > 0 && parsedQty <= 100;
  const effectiveQty = isValidQty ? Math.round(parsedQty * 100) / 100 : 1;

  const {
    results: replaceResults,
    isLoading: isSearchingReplace,
    hasNextPage,
    fetchNextPage,
    isFetchingNextPage,
  } = useFoodSearch({
    searchTerm: debouncedSearch,
    pageSize: 20,
    mealTime: draftMealTime,
    enabled: visible && mode === "replace",
  });

  const localizedItem = useMemo(
    () =>
      resolveLocalizedMealFood(
        { ...item, multiplier: effectiveQty },
        { language: i18n.language, t },
      ),
    [item, effectiveQty, i18n.language, t],
  );

  const handleStepQty = (delta: number) => {
    const base = isValidQty ? effectiveQty : 1;
    const next = Math.max(0.25, Math.min(100, Math.round((base + delta) * 100) / 100));
    setQtyInput(formatMultiplierText(next));
    setErrorMessage(null);
  };

  const handleSavePress = async () => {
    if (!isValidQty || isPending) return;
    setErrorMessage(null);
    try {
      await onSave({
        multiplier: effectiveQty,
        mealTime: draftMealTime,
        consumedAt: draftConsumedAt,
      });
    } catch {
      setErrorMessage(t("daySummary.actionError"));
    }
  };

  const handleDeletePress = async () => {
    if (isPending) return;
    setErrorMessage(null);
    try {
      await onDelete();
    } catch {
      setErrorMessage(t("daySummary.actionError"));
    }
  };

  const handleSelectReplacement = async (food: Datum) => {
    if (isPending) return;
    setErrorMessage(null);
    try {
      await onReplace({
        replacementFood: {
          id: food.id,
          multiplier: effectiveQty,
          name: food.name,
          name_en: food.name_en,
          name_ar: food.name_ar,
          protein: food.protein,
          carbohydrate: food.carbohydrate,
          fat: food.fat,
          energy: food.energy,
        },
        targetMealTime: draftMealTime,
      });
    } catch {
      setErrorMessage(t("daySummary.actionError"));
    }
  };

  const cardWidth = Math.min(
    responsiveSize(460, { axis: "width", min: 300, max: 520 }),
    520,
  );
  const stepperBtnSize = responsiveSize(42, { min: 38, max: 48 });

  const scaledProtein = Math.round((item.protein || 0) * effectiveQty);
  const scaledCarbs = Math.round((item.carbohydrate || 0) * effectiveQty);
  const scaledFat = Math.round((item.total_fat || 0) * effectiveQty);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        className="flex-1 items-center justify-center bg-black/55 px-4 py-6"
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("General.CANCEL")}
          onPress={() => {
            if (!isPending) onClose();
          }}
          className="absolute inset-0"
        />

        <View
          testID="edit-meal-item-modal"
          style={{
            width: "100%",
            maxWidth: cardWidth,
            maxHeight: "88%",
          }}
          className="overflow-hidden rounded-2xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900"
        >
          {/* Header */}
          <View className="flex-row items-center justify-between gap-3 border-b border-gray-100 px-4 py-3.5 dark:border-gray-800">
            <View className="flex-1">
              <Text className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                {mode === "replace"
                  ? t("daySummary.replaceSearchTitle")
                  : t("daySummary.modalTitle")}
              </Text>
              <Text
                numberOfLines={1}
                style={{ textAlign: isRTL ? "right" : "left" }}
                className="text-base font-bold text-gray-900 dark:text-white"
              >
                {localizedItem.title}
              </Text>
              <View
                testID="edit-meal-decoupled-meta"
                className="mt-1 flex-row flex-wrap items-center gap-1.5"
              >
                <View className="rounded-md bg-slate-100 px-1.5 py-0.5 dark:bg-zinc-800">
                  <Text className="text-[10px] font-semibold text-slate-700 dark:text-slate-300">
                    {t("daySummary.metaSlotLabel", {
                      slot: resolveMealSlotLabel({
                        mealTime: draftMealTime,
                        orderedMainSlots,
                        t,
                        variant: "short",
                      }),
                    })}
                  </Text>
                </View>
                <View className="rounded-md bg-slate-100 px-1.5 py-0.5 dark:bg-zinc-800">
                  <Text className="text-[10px] font-semibold text-slate-700 dark:text-slate-300">
                    {t("daySummary.metaTimeLabel", {
                      time: draftConsumedAt.toLocaleTimeString(
                        i18n.language?.startsWith("ar") ? "ar" : "en-US",
                        { hour: "2-digit", minute: "2-digit" },
                      ),
                    })}
                  </Text>
                </View>
                <View className="rounded-md bg-sky-50 px-1.5 py-0.5 dark:bg-sky-950/60">
                  <Text className="text-[10px] font-semibold text-sky-800 dark:text-sky-200">
                    {(() => {
                      const tag = classifySemanticTag(item, {
                        slotId: draftMealTime,
                      });
                      const tagText =
                        tag === "beverage"
                          ? t("daySummary.tagBeverage")
                          : tag === "fruit_snack"
                            ? t("daySummary.tagSnack")
                            : tag === "compound_item"
                              ? t("daySummary.tagCompound")
                              : tag === "supplement"
                                ? t("daySummary.tagSupplement")
                                : t("daySummary.tagMain");
                      return t("daySummary.metaTagLabel", { tag: tagText });
                    })()}
                  </Text>
                </View>
              </View>
            </View>
            <Pressable
              testID="edit-meal-modal-close"
              accessibilityRole="button"
              accessibilityLabel={t("General.CANCEL")}
              disabled={isPending}
              onPress={onClose}
              style={{
                width: responsiveSize(36, { min: 34, max: 42 }),
                height: responsiveSize(36, { min: 34, max: 42 }),
              }}
              className="items-center justify-center rounded-full bg-gray-100 dark:bg-gray-800"
            >
              <Ionicons
                name="close"
                size={20}
                color={isDark ? "#E5E7EB" : "#374151"}
              />
            </Pressable>
          </View>

          {errorMessage && (
            <View className="mx-4 mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 dark:border-red-900/60 dark:bg-red-950/40">
              <Text className="text-xs font-medium text-red-700 dark:text-red-300">
                {errorMessage}
              </Text>
            </View>
          )}

          {mode === "replace" ? (
            <View className="flex-1 px-4 pb-4 pt-3" style={{ minHeight: 360 }}>
              <View className="mb-3 flex-row items-center gap-2">
                <View className="flex-1 flex-row items-center gap-2 rounded-xl border border-gray-300 bg-gray-50 px-3 py-2 dark:border-gray-700 dark:bg-gray-800">
                  <Ionicons
                    name="search"
                    size={18}
                    color={isDark ? "#9CA3AF" : "#6B7280"}
                  />
                  <TextInput
                    testID="edit-meal-replace-search-input"
                    value={searchTerm}
                    onChangeText={setSearchTerm}
                    placeholder={t("daySummary.replaceSearchPlaceholder")}
                    placeholderTextColor={isDark ? "#9CA3AF" : "#6B7280"}
                    style={{ textAlign: isRTL ? "right" : "left" }}
                    className="flex-1 text-sm text-gray-900 dark:text-white"
                  />
                  {searchTerm.length > 0 && (
                    <Pressable onPress={() => setSearchTerm("")}>
                      <Ionicons
                        name="close-circle"
                        size={18}
                        color={isDark ? "#9CA3AF" : "#6B7280"}
                      />
                    </Pressable>
                  )}
                </View>
                <Pressable
                  testID="edit-meal-replace-cancel"
                  accessibilityRole="button"
                  onPress={() => setMode("edit")}
                  className="rounded-xl border border-gray-300 px-3 py-2.5 dark:border-gray-700"
                >
                  <Text className="text-xs font-semibold text-gray-700 dark:text-gray-200">
                    {t("daySummary.replaceCancel")}
                  </Text>
                </Pressable>
              </View>

              {isPending ? (
                <View className="items-center justify-center gap-2 py-10">
                  <ActivityIndicator
                    size="small"
                    color={isDark ? "#34D399" : "#059669"}
                  />
                  <Text className="text-xs font-medium text-gray-600 dark:text-gray-300">
                    {t("daySummary.replacingProgress")}
                  </Text>
                </View>
              ) : (
                <FlatList
                  data={replaceResults}
                  keyExtractor={(entry) => entry.id}
                  keyboardShouldPersistTaps="handled"
                  showsVerticalScrollIndicator={false}
                  style={{ maxHeight: responsiveSize(360, { axis: "height", min: 240, max: 420 }) }}
                  onEndReachedThreshold={0.4}
                  onEndReached={() => {
                    if (hasNextPage && !isFetchingNextPage) {
                      void fetchNextPage();
                    }
                  }}
                  ListEmptyComponent={
                    <View className="items-center justify-center py-10">
                      {isSearchingReplace ? (
                        <ActivityIndicator
                          size="small"
                          color={isDark ? "#34D399" : "#059669"}
                        />
                      ) : (
                        <Text className="text-sm text-gray-500 dark:text-gray-400">
                          {t("foods.noResults")}
                        </Text>
                      )}
                    </View>
                  }
                  renderItem={({ item: food }) => {
                    const displayTitle = localizeFoodDisplayName(
                      food,
                      i18n.language,
                    );
                    const categoryLabel = isRTL
                      ? food.category_ar || food.category
                      : food.category || food.category_ar;
                    const optionCaloriesText = `${Math.round((food.energy || 0) * effectiveQty)} ${t("General.CAL")}`;
                    return (
                      <Pressable
                        testID={`edit-meal-replace-option-${food.id}`}
                        accessibilityRole="button"
                        onPress={() => handleSelectReplacement(food)}
                        className="mb-2 flex-row items-center justify-between gap-3 rounded-xl border border-gray-200 bg-gray-50 px-3 py-2.5 active:opacity-80 dark:border-gray-700 dark:bg-gray-800/80"
                      >
                        <View className="flex-1">
                          <Text
                            numberOfLines={1}
                            style={{ textAlign: isRTL ? "right" : "left" }}
                            className="text-sm font-bold text-gray-900 dark:text-white"
                          >
                            {displayTitle}
                          </Text>
                          {!!categoryLabel && (
                            <Text
                              numberOfLines={1}
                              style={{ textAlign: isRTL ? "right" : "left" }}
                              className="text-[11px] text-gray-500 dark:text-gray-400"
                            >
                              {categoryLabel}
                            </Text>
                          )}
                          <Text
                            style={{ textAlign: isRTL ? "right" : "left" }}
                            className="mt-0.5 text-[11px] text-gray-600 dark:text-gray-300"
                          >
                            {t("daySummary.macrosLine", {
                              protein: Math.round((food.protein || 0) * effectiveQty),
                              carbs: Math.round((food.carbohydrate || 0) * effectiveQty),
                              fat: Math.round((food.fat || 0) * effectiveQty),
                            })}
                          </Text>
                        </View>
                        <View className="items-end">
                          <Text
                            style={{ fontVariant: ["tabular-nums"] }}
                            className="text-xs font-bold text-emerald-700 dark:text-emerald-400"
                          >
                            {optionCaloriesText}
                          </Text>
                        </View>
                      </Pressable>
                    );
                  }}
                />
              )}
            </View>
          ) : (
            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ padding: 16, gap: 14 }}
              showsVerticalScrollIndicator={false}
            >
              {/* Quantity */}
              <View className="gap-2">
                <Text className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                  {t("daySummary.quantityLabel")}
                </Text>
                <View className="flex-row items-center gap-2">
                  <Pressable
                    testID="edit-meal-qty-dec"
                    accessibilityRole="button"
                    accessibilityLabel={t("daySummary.decreaseQty")}
                    disabled={isPending}
                    onPress={() => handleStepQty(-0.25)}
                    style={{ width: stepperBtnSize, height: stepperBtnSize }}
                    className="items-center justify-center rounded-xl border border-gray-300 bg-gray-50 active:opacity-80 dark:border-gray-700 dark:bg-gray-800"
                  >
                    <Ionicons
                      name="remove"
                      size={20}
                      color={isDark ? "#F3F4F6" : "#111827"}
                    />
                  </Pressable>
                  <TextInput
                    testID="edit-meal-qty-input"
                    value={qtyInput}
                    onChangeText={(text) => {
                      setQtyInput(text);
                      setErrorMessage(null);
                    }}
                    keyboardType="decimal-pad"
                    accessibilityLabel={t("daySummary.quantityLabel")}
                    style={{
                      height: stepperBtnSize,
                      fontVariant: ["tabular-nums"],
                    }}
                    className="flex-1 rounded-xl border border-gray-300 bg-white px-3 text-center text-base font-bold text-gray-900 dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                  />
                  <Pressable
                    testID="edit-meal-qty-inc"
                    accessibilityRole="button"
                    accessibilityLabel={t("daySummary.increaseQty")}
                    disabled={isPending}
                    onPress={() => handleStepQty(0.25)}
                    style={{ width: stepperBtnSize, height: stepperBtnSize }}
                    className="items-center justify-center rounded-xl border border-gray-300 bg-gray-50 active:opacity-80 dark:border-gray-700 dark:bg-gray-800"
                  >
                    <Ionicons
                      name="add"
                      size={20}
                      color={isDark ? "#F3F4F6" : "#111827"}
                    />
                  </Pressable>
                </View>

                <View className="flex-row gap-2">
                  {QUICK_QUANTITIES.map((preset) => {
                    const active =
                      isValidQty && Math.abs(effectiveQty - preset) < 0.01;
                    return (
                      <Pressable
                        key={preset}
                        testID={`edit-meal-qty-preset-${preset}`}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                        onPress={() => {
                          setQtyInput(String(preset));
                          setErrorMessage(null);
                        }}
                        className={`flex-1 items-center rounded-lg border py-1.5 ${
                          active
                            ? "border-emerald-600 bg-emerald-50 dark:border-emerald-500 dark:bg-emerald-950/50"
                            : "border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-800"
                        }`}
                      >
                        <Text
                          style={{ fontVariant: ["tabular-nums"] }}
                          className={`text-xs font-bold ${
                            active
                              ? "text-emerald-700 dark:text-emerald-300"
                              : "text-gray-700 dark:text-gray-300"
                          }`}
                        >
                          {t("daySummary.quantityBadge", {
                            multiplier: preset,
                          })}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                {!isValidQty && (
                  <Text className="text-xs font-medium text-red-600 dark:text-red-400">
                    {t("daySummary.invalidQuantity")}
                  </Text>
                )}
              </View>

              {/* Live Nutrition Preview */}
              <View className="rounded-xl border border-gray-200 bg-gray-50 px-3.5 py-2.5 dark:border-gray-800 dark:bg-gray-800/70">
                <Text className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">
                  {t("daySummary.previewLabel")}
                </Text>
                {localizedItem.isSupplement ? (
                  <View className="mt-1 gap-0.5">
                    <Text className="text-sm font-bold text-teal-700 dark:text-teal-300">
                      {localizedItem.rightBadgeText ??
                        localizedItem.mealsListDescription}
                    </Text>
                    {!!localizedItem.mainDescription && (
                      <Text className="text-xs text-gray-600 dark:text-gray-300">
                        {localizedItem.mainDescription}
                      </Text>
                    )}
                  </View>
                ) : (
                  <View className="mt-1 flex-row items-center justify-between gap-2">
                    <Text
                      style={{ fontVariant: ["tabular-nums"] }}
                      className="text-sm font-bold text-gray-900 dark:text-white"
                    >
                      {localizedItem.scaledCalories} {t("General.CAL")}
                    </Text>
                    <Text
                      style={{ fontVariant: ["tabular-nums"] }}
                      className="text-xs font-medium text-gray-600 dark:text-gray-300"
                    >
                      {t("daySummary.macrosLine", {
                        protein: scaledProtein,
                        carbs: scaledCarbs,
                        fat: scaledFat,
                      })}
                    </Text>
                  </View>
                )}
              </View>

              {/* Meal Category Switcher */}
              <View className="gap-2">
                <Text className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                  {t("daySummary.mealTypeLabel")}
                </Text>
                <View className="flex-row flex-wrap gap-2">
                  {mealTypeOptions.map((mt) => {
                    const selected = draftMealTime === mt;
                    return (
                      <Pressable
                        key={mt}
                        testID={`edit-meal-type-${mt}`}
                        accessibilityRole="button"
                        accessibilityState={{ selected, disabled: isPending }}
                        disabled={isPending}
                        onPress={() => setDraftMealTime(mt)}
                        style={{ minWidth: "47%", flexGrow: 1 }}
                        className={`items-center justify-center rounded-xl border px-3 py-2.5 ${
                          selected
                            ? "border-emerald-600 bg-emerald-50 dark:border-emerald-500 dark:bg-emerald-950/60"
                            : "border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800"
                        }`}
                      >
                        <Text
                          className={`text-xs font-bold ${
                            selected
                              ? "text-emerald-800 dark:text-emerald-200"
                              : "text-gray-700 dark:text-gray-300"
                          }`}
                        >
                          {resolveMealSlotLabel({
                            mealTime: mt,
                            orderedMainSlots,
                            t,
                            variant: "full",
                          })}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              {/* Actual Consumption Timestamp Editor */}
              <View className="gap-1.5">
                <Text
                  style={{ textAlign: isRTL ? "right" : "left" }}
                  className="text-xs font-semibold text-gray-700 dark:text-gray-300"
                >
                  {t("consumedAt.editFieldLabel")}
                </Text>
                <ConsumedAtChip
                  variant="form"
                  value={draftConsumedAt}
                  disabled={isPending}
                  testID="edit-meal-consumed-at-chip"
                  onChange={(nextDate) => {
                    setDraftConsumedAt(nextDate);
                    setErrorMessage(null);
                  }}
                />
              </View>

              {/* Replace CTA */}
              <Pressable
                testID="edit-meal-replace-btn"
                accessibilityRole="button"
                disabled={isPending}
                onPress={() => {
                  setConfirmDelete(false);
                  setMode("replace");
                }}
                className="flex-row items-center justify-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50/70 px-4 py-2.5 active:opacity-80 dark:border-emerald-800 dark:bg-emerald-950/30"
              >
                <Ionicons
                  name="swap-horizontal"
                  size={18}
                  color={isDark ? "#34D399" : "#059669"}
                />
                <Text className="text-sm font-semibold text-emerald-800 dark:text-emerald-200">
                  {t("daySummary.replaceFoodCta")}
                </Text>
              </Pressable>

              {/* Delete Section */}
              {confirmDelete ? (
                <View className="gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3 dark:border-red-900/60 dark:bg-red-950/40">
                  <Text className="text-xs font-semibold text-red-900 dark:text-red-200">
                    {t("daySummary.deleteConfirmTitle", { date: dateLabel })}
                  </Text>
                  <View className="flex-row gap-2">
                    <Pressable
                      testID="edit-meal-delete-cancel"
                      accessibilityRole="button"
                      disabled={isPending}
                      onPress={() => setConfirmDelete(false)}
                      className="flex-1 items-center rounded-lg border border-gray-300 bg-white py-2 dark:border-gray-700 dark:bg-gray-800"
                    >
                      <Text className="text-xs font-semibold text-gray-800 dark:text-gray-200">
                        {t("daySummary.deleteCancel")}
                      </Text>
                    </Pressable>
                    <Pressable
                      testID="edit-meal-delete-confirm"
                      accessibilityRole="button"
                      disabled={isPending}
                      onPress={handleDeletePress}
                      className="flex-1 items-center rounded-lg bg-red-600 py-2 active:opacity-85"
                    >
                      <Text className="text-xs font-bold text-white">
                        {t("daySummary.deleteConfirmCta")}
                      </Text>
                    </Pressable>
                  </View>
                </View>
              ) : (
                <Pressable
                  testID="edit-meal-delete-btn"
                  accessibilityRole="button"
                  disabled={isPending}
                  onPress={() => setConfirmDelete(true)}
                  className="flex-row items-center justify-center gap-2 rounded-xl border border-red-200 bg-red-50/70 px-4 py-2.5 active:opacity-80 dark:border-red-900/50 dark:bg-red-950/30"
                >
                  <Ionicons
                    name="trash-outline"
                    size={17}
                    color={isDark ? "#F87171" : "#DC2626"}
                  />
                  <Text className="text-sm font-semibold text-red-700 dark:text-red-300">
                    {t("daySummary.deleteCta")}
                  </Text>
                </Pressable>
              )}

              {/* Primary Save CTA */}
              <Pressable
                testID="edit-meal-save-btn"
                accessibilityRole="button"
                accessibilityState={{ disabled: !isValidQty || isPending }}
                disabled={!isValidQty || isPending}
                onPress={handleSavePress}
                className={`items-center justify-center rounded-xl py-3 ${
                  !isValidQty || isPending
                    ? "bg-emerald-600/50"
                    : "bg-emerald-600 active:opacity-90"
                }`}
              >
                <Text className="text-sm font-bold text-white">
                  {isPending
                    ? t("daySummary.savingChanges")
                    : t("daySummary.saveChanges")}
                </Text>
              </Pressable>
            </ScrollView>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

export default EditMealItemModal;
