import React from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { ConsumedAtChip } from "@/src/components/ConsumedAtChip";
import type { Datum } from "@/src/query/hooks/useFoodSearch";
import { resolveMealSlotLabel } from "@/src/utils/nutritionSystem";
import {
  computeScaledMacroAmount,
  PORTION_QUANTITY_BOUNDS,
} from "@/src/utils/portionQuantity";
import { localizeFoodDisplayName } from "@/src/utils/usdaDatabase";
import {
  QUICK_QUANTITIES,
  type EditMealItemDraftController,
} from "./useEditMealItemDraft";

const formatCaloriesWithUnit = (
  calories: number | string,
  t: EditMealItemDraftController["t"],
): string => `${calories} ${t("General.CAL")}`;

export const EditMealModalHeader: React.FC<{
  draft: EditMealItemDraftController;
  isPending: boolean;
  onClose: () => void;
}> = ({ draft, isPending, onClose }) => {
  const { t, isRTL, isDark, language, orderedMainSlots } = draft;
  const formattedTime = draft.draftConsumedAt.toLocaleTimeString(
    language?.startsWith("ar") ? "ar" : "en-US",
    { hour: "2-digit", minute: "2-digit" },
  );

  return (
    <View className="flex-row items-center justify-between gap-3 border-b border-gray-100 px-4 py-3.5 dark:border-gray-800">
      <View className="min-w-0 flex-1">
        <Text className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
          {draft.mode === "replace"
            ? t("daySummary.replaceSearchTitle")
            : t("daySummary.modalTitle")}
        </Text>
        <Text
          numberOfLines={1}
          style={{ textAlign: isRTL ? "right" : "left" }}
          className="text-base font-bold text-gray-900 dark:text-white"
        >
          {draft.localizedItem.title}
        </Text>
        <View
          testID="edit-meal-decoupled-meta"
          className="mt-1 flex-row flex-wrap items-center gap-1.5"
        >
          <View className="rounded-md bg-slate-100 px-1.5 py-0.5 dark:bg-zinc-800">
            <Text className="text-[10px] font-semibold text-slate-700 dark:text-slate-300">
              {t("daySummary.metaSlotLabel", {
                slot: resolveMealSlotLabel({
                  mealTime: draft.draftMealTime,
                  orderedMainSlots,
                  t,
                  variant: "short",
                }),
              })}
            </Text>
          </View>
          <View className="rounded-md bg-slate-100 px-1.5 py-0.5 dark:bg-zinc-800">
            <Text className="text-[10px] font-semibold text-slate-700 dark:text-slate-300">
              {t("daySummary.metaTimeLabel", { time: formattedTime })}
            </Text>
          </View>
          <View className="rounded-md bg-sky-50 px-1.5 py-0.5 dark:bg-sky-950/60">
            <Text className="text-[10px] font-semibold text-sky-800 dark:text-sky-200">
              {t("daySummary.metaTagLabel", {
                tag: t(draft.semanticTagLabelKey),
              })}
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
          width: draft.closeBtnSize,
          height: draft.closeBtnSize,
        }}
        className="shrink-0 items-center justify-center rounded-full bg-gray-100 dark:bg-gray-800"
      >
        <Ionicons
          name="close"
          size={20}
          color={isDark ? "#E5E7EB" : "#374151"}
        />
      </Pressable>
    </View>
  );
};

const ReplacementFoodRow: React.FC<{
  food: Datum;
  effectiveQty: number;
  language: string;
  isRTL: boolean;
  t: EditMealItemDraftController["t"];
  onSelect: (food: Datum) => void;
}> = ({ food, effectiveQty, language, isRTL, t, onSelect }) => {
  const displayTitle = localizeFoodDisplayName(food, language);
  const categoryLabel = isRTL
    ? food.category_ar || food.category
    : food.category || food.category_ar;
  const optionCalories = Math.round(
    computeScaledMacroAmount(food.energy, effectiveQty),
  );

  return (
    <Pressable
      testID={`edit-meal-replace-option-${food.id}`}
      accessibilityRole="button"
      onPress={() => onSelect(food)}
      className="mb-2 flex-row items-center justify-between gap-3 rounded-xl border border-gray-200 bg-gray-50 px-3 py-2.5 active:opacity-80 dark:border-gray-700 dark:bg-gray-800/80"
    >
      <View className="min-w-0 flex-1">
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
            protein: Math.round(
              computeScaledMacroAmount(food.protein, effectiveQty),
            ),
            carbs: Math.round(
              computeScaledMacroAmount(food.carbohydrate, effectiveQty),
            ),
            fat: Math.round(computeScaledMacroAmount(food.fat, effectiveQty)),
          })}
        </Text>
      </View>
      <View className="shrink-0 items-end">
        <Text
          style={{ fontVariant: ["tabular-nums"] }}
          className="text-xs font-bold text-emerald-700 dark:text-emerald-400"
        >
          {formatCaloriesWithUnit(optionCalories, t)}
        </Text>
      </View>
    </Pressable>
  );
};

export const EditMealReplacePanel: React.FC<{
  draft: EditMealItemDraftController;
  isPending: boolean;
}> = ({ draft, isPending }) => {
  const { t, isDark, isRTL, replaceSearch } = draft;

  return (
    <View className="flex-1 px-4 pb-4 pt-3" style={{ minHeight: 360 }}>
      <View className="mb-3 flex-row items-center gap-2">
        <View className="min-w-0 flex-1 flex-row items-center gap-2 rounded-xl border border-gray-300 bg-gray-50 px-3 py-2 dark:border-gray-700 dark:bg-gray-800">
          <Ionicons
            name="search"
            size={18}
            color={isDark ? "#9CA3AF" : "#6B7280"}
          />
          <TextInput
            testID="edit-meal-replace-search-input"
            value={draft.searchTerm}
            onChangeText={draft.setSearchTerm}
            placeholder={t("daySummary.replaceSearchPlaceholder")}
            placeholderTextColor={isDark ? "#9CA3AF" : "#6B7280"}
            style={{ minWidth: 0, textAlign: isRTL ? "right" : "left" }}
            className="min-w-0 flex-1 text-sm text-gray-900 dark:text-white"
          />
          {draft.searchTerm.length > 0 && (
            <Pressable onPress={() => draft.setSearchTerm("")}>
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
          onPress={draft.handleCancelReplaceMode}
          className="shrink-0 rounded-xl border border-gray-300 px-3 py-2.5 dark:border-gray-700"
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
          data={replaceSearch.results}
          keyExtractor={(entry) => entry.id}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          style={{ maxHeight: draft.replaceListMaxHeight }}
          onEndReachedThreshold={0.4}
          onEndReached={() => {
            if (replaceSearch.hasNextPage && !replaceSearch.isFetchingNextPage) {
              void replaceSearch.fetchNextPage();
            }
          }}
          ListEmptyComponent={
            <View className="items-center justify-center py-10">
              {replaceSearch.isLoading ? (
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
          renderItem={({ item: food }) => (
            <ReplacementFoodRow
              food={food}
              effectiveQty={draft.effectiveQty}
              language={draft.language}
              isRTL={isRTL}
              t={t}
              onSelect={draft.handleSelectReplacement}
            />
          )}
        />
      )}
    </View>
  );
};

export const EditMealEditorPanel: React.FC<{
  draft: EditMealItemDraftController;
  dateLabel: string;
  isPending: boolean;
}> = ({ draft, dateLabel, isPending }) => {
  const { t, isDark, isRTL, stepperBtnSize, localizedItem } = draft;
  const fineStep = PORTION_QUANTITY_BOUNDS.fineStep;

  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: 16, gap: 14 }}
      showsVerticalScrollIndicator={false}
    >
      <View className="gap-2">
        <Text className="text-xs font-semibold text-gray-700 dark:text-gray-300">
          {t("daySummary.quantityLabel")}
        </Text>
        <View className="w-full min-w-0 flex-row items-center gap-2">
          <Pressable
            testID="edit-meal-qty-dec"
            accessibilityRole="button"
            accessibilityLabel={t("daySummary.decreaseQty")}
            disabled={isPending}
            onPress={() => draft.handleStepQty(-fineStep)}
            style={{ width: stepperBtnSize, height: stepperBtnSize }}
            className="shrink-0 items-center justify-center rounded-xl border border-gray-300 bg-gray-50 active:opacity-80 dark:border-gray-700 dark:bg-gray-800"
          >
            <Ionicons
              name="remove"
              size={20}
              color={isDark ? "#F3F4F6" : "#111827"}
            />
          </Pressable>
          <TextInput
            testID="edit-meal-qty-input"
            value={draft.qtyInput}
            onChangeText={draft.handleQtyTextChange}
            keyboardType="decimal-pad"
            accessibilityLabel={t("daySummary.quantityLabel")}
            style={{
              height: stepperBtnSize,
              minWidth: 0,
              fontVariant: ["tabular-nums"],
            }}
            className="min-w-0 flex-1 rounded-xl border border-gray-300 bg-white px-3 text-center text-base font-bold text-gray-900 dark:border-gray-700 dark:bg-gray-800 dark:text-white"
          />
          <Pressable
            testID="edit-meal-qty-inc"
            accessibilityRole="button"
            accessibilityLabel={t("daySummary.increaseQty")}
            disabled={isPending}
            onPress={() => draft.handleStepQty(fineStep)}
            style={{ width: stepperBtnSize, height: stepperBtnSize }}
            className="shrink-0 items-center justify-center rounded-xl border border-gray-300 bg-gray-50 active:opacity-80 dark:border-gray-700 dark:bg-gray-800"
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
              draft.isValidQty && Math.abs(draft.effectiveQty - preset) < 0.01;
            return (
              <Pressable
                key={preset}
                testID={`edit-meal-qty-preset-${preset}`}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => draft.handleSelectPresetQty(preset)}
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
                  {t("daySummary.quantityBadge", { multiplier: preset })}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {!draft.isValidQty && (
          <Text className="text-xs font-medium text-red-600 dark:text-red-400">
            {t("daySummary.invalidQuantity")}
          </Text>
        )}
      </View>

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
          <View className="mt-1 flex-row flex-wrap items-center justify-between gap-2">
            <Text
              style={{ fontVariant: ["tabular-nums"] }}
              className="shrink-0 text-sm font-bold text-gray-900 dark:text-white"
            >
              {formatCaloriesWithUnit(localizedItem.scaledCalories, t)}
            </Text>
            <Text
              style={{
                minWidth: 0,
                flexShrink: 1,
                fontVariant: ["tabular-nums"],
                textAlign: isRTL ? "left" : "right",
              }}
              className="min-w-0 shrink text-xs font-medium text-gray-600 dark:text-gray-300"
            >
              {t("daySummary.macrosLine", {
                protein: draft.scaledProtein,
                carbs: draft.scaledCarbs,
                fat: draft.scaledFat,
              })}
            </Text>
          </View>
        )}
      </View>

      <View className="gap-2">
        <Text className="text-xs font-semibold text-gray-700 dark:text-gray-300">
          {t("daySummary.mealTypeLabel")}
        </Text>
        <View className="flex-row flex-wrap gap-2">
          {draft.mealTypeOptions.map((mt) => {
            const selected = draft.draftMealTime === mt;
            return (
              <Pressable
                key={mt}
                testID={`edit-meal-type-${mt}`}
                accessibilityRole="button"
                accessibilityState={{ selected, disabled: isPending }}
                disabled={isPending}
                onPress={() => draft.setDraftMealTime(mt)}
                style={{ minWidth: "47%", maxWidth: "100%", flexGrow: 1 }}
                className={`items-center justify-center rounded-xl border px-3 py-2.5 ${
                  selected
                    ? "border-emerald-600 bg-emerald-50 dark:border-emerald-500 dark:bg-emerald-950/60"
                    : "border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800"
                }`}
              >
                <Text
                  className={`text-center text-xs font-bold ${
                    selected
                      ? "text-emerald-800 dark:text-emerald-200"
                      : "text-gray-700 dark:text-gray-300"
                  }`}
                >
                  {resolveMealSlotLabel({
                    mealTime: mt,
                    orderedMainSlots: draft.orderedMainSlots,
                    t,
                    variant: "full",
                  })}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View className="gap-1.5">
        <Text
          style={{ textAlign: isRTL ? "right" : "left" }}
          className="text-xs font-semibold text-gray-700 dark:text-gray-300"
        >
          {t("consumedAt.editFieldLabel")}
        </Text>
        <ConsumedAtChip
          variant="form"
          value={draft.draftConsumedAt}
          disabled={isPending}
          testID="edit-meal-consumed-at-chip"
          onChange={draft.handleConsumedAtChange}
        />
      </View>

      <Pressable
        testID="edit-meal-replace-btn"
        accessibilityRole="button"
        disabled={isPending}
        onPress={draft.handleOpenReplaceMode}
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

      {draft.confirmDelete ? (
        <View className="gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3 dark:border-red-900/60 dark:bg-red-950/40">
          <Text className="text-xs font-semibold text-red-900 dark:text-red-200">
            {t("daySummary.deleteConfirmTitle", { date: dateLabel })}
          </Text>
          <View className="flex-row gap-2">
            <Pressable
              testID="edit-meal-delete-cancel"
              accessibilityRole="button"
              disabled={isPending}
              onPress={() => draft.setConfirmDelete(false)}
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
              onPress={draft.handleDeletePress}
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
          onPress={() => draft.setConfirmDelete(true)}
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

      <Pressable
        testID="edit-meal-save-btn"
        accessibilityRole="button"
        accessibilityState={{ disabled: !draft.isValidQty || isPending }}
        disabled={!draft.isValidQty || isPending}
        onPress={draft.handleSavePress}
        className={`items-center justify-center rounded-xl py-3 ${
          !draft.isValidQty || isPending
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
  );
};
