import React, { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import ScreenView from "@/src/components/ScreenView";
import CatalogPickerModal, {
  type CatalogPickerFood,
} from "@/src/components/CatalogPickerModal";
import { useProportionalScale } from "@/src/utils/scaling";
import {
  addFavorite,
  favoriteInputFromFood,
  getFavoritesRevision,
  readFavorites,
  removeFavorite,
  restoreFavorite,
  setFavoriteTags,
  subscribeFavorites,
  type FavoriteRecord,
  type FavoriteTag,
  type FavoriteItemType,
} from "@/src/utils/favorites";
import {
  duplicateCustomRecipe,
  getCustomRecipesRevision,
  readCustomRecipes,
  subscribeCustomRecipes,
  type CustomRecipe,
} from "@/src/utils/customRecipes";

type TabKey = FavoriteItemType;
type FilterKey = "all" | FavoriteTag;

const FILTER_TAGS: readonly FilterKey[] = ["all", "quick", "staple"];

export default function FavoritesScreen() {
  const { t, i18n } = useTranslation();
  const { responsiveSize } = useProportionalScale();
  const language = i18n.resolvedLanguage ?? i18n.language ?? "ar";
  const isRTL = i18n.dir(language) === "rtl";
  const isAr = language.startsWith("ar");

  const favoritesRevision = useSyncExternalStore(
    subscribeFavorites,
    getFavoritesRevision,
    getFavoritesRevision,
  );
  const recipesRevision = useSyncExternalStore(
    subscribeCustomRecipes,
    getCustomRecipesRevision,
    getCustomRecipesRevision,
  );

  const [tab, setTab] = useState<TabKey>("food");
  const [filter, setFilter] = useState<FilterKey>("all");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [undoRecord, setUndoRecord] = useState<FavoriteRecord | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const favorites =
    favoritesRevision >= 0 ? readFavorites().items : [];
  const recipes =
    recipesRevision >= 0 ? readCustomRecipes().recipes : [];

  const counts = useMemo(
    () => ({
      food: favorites.filter((item) => item.type === "food").length,
      drink: favorites.filter((item) => item.type === "drink").length,
    }),
    [favorites],
  );

  const visibleFavorites = useMemo(
    () =>
      favorites
        .filter((item) => item.type === tab)
        .filter(
          (item) => filter === "all" || item.tags.includes(filter),
        )
        .sort((a, b) => b.updatedAt - a.updatedAt),
    [favorites, filter, tab],
  );

  const visibleRecipes = useMemo(
    () => recipes.filter((recipe) => recipe.type === tab),
    [recipes, tab],
  );

  const displayName = useCallback(
    (item: { name?: string; name_en?: string; name_ar?: string; id?: string }) =>
      isAr
        ? item.name_ar || item.name || item.id || ""
        : item.name_en || item.name || item.id || "",
    [isAr],
  );

  const openBuilder = useCallback(
    (type: FavoriteItemType, recipeId?: string) => {
      router.push({
        pathname: "/customBuilder",
        params: {
          type: type === "drink" ? "drink" : "meal",
          ...(recipeId ? { recipeId } : {}),
        },
      });
    },
    [],
  );

  const handlePick = useCallback(
    (food: CatalogPickerFood) => {
      const outcome = addFavorite(tab, favoriteInputFromFood(food));
      if (!outcome.ok) {
        setErrorMessage(outcome.error ?? "favorites_write_failed");
        return;
      }
      setErrorMessage(null);
      setNotice(t("favorites.messages.added", { name: displayName(food) }));
      setPickerOpen(false);
    },
    [displayName, t, tab],
  );

  const handleRemove = useCallback((record: FavoriteRecord) => {
    const outcome = removeFavorite(record.type, record.itemId);
    if (!outcome.ok) {
      if (!outcome.locked) {
        setErrorMessage(outcome.error ?? "favorites_write_failed");
      }
      return;
    }
    setErrorMessage(null);
    if (outcome.removed) {
      setUndoRecord(outcome.removed);
      setNotice(null);
    }
  }, []);

  const handleUndo = useCallback(() => {
    if (!undoRecord) return;
    const outcome = restoreFavorite(undoRecord);
    if (!outcome.ok) {
      if (!outcome.locked) {
        setErrorMessage(outcome.error ?? "favorites_write_failed");
      }
      return;
    }
    setUndoRecord(null);
    setErrorMessage(null);
    setNotice(t("favorites.messages.undoSuccess"));
  }, [t, undoRecord]);

  const handleToggleTag = useCallback(
    (record: FavoriteRecord, tag: FavoriteTag) => {
      const nextTags = record.tags.includes(tag)
        ? record.tags.filter((item) => item !== tag)
        : [...record.tags, tag];
      const outcome = setFavoriteTags(record.type, record.itemId, nextTags);
      if (!outcome.ok && !outcome.locked) {
        setErrorMessage(outcome.error ?? "favorites_write_failed");
      }
    },
    [],
  );

  const handleDuplicate = useCallback(
    (recipe: CustomRecipe) => {
      const outcome = duplicateCustomRecipe(
        recipe.id,
        t("favorites.actions.copyName", { name: recipe.name }),
      );
      if (!outcome.ok) {
        setErrorMessage(outcome.error);
        return;
      }
      setErrorMessage(null);
      setNotice(t("favorites.messages.duplicated", { name: recipe.name }));
    },
    [t],
  );

  const favoriteKeySet = useMemo(
    () => new Set(favorites.map((item) => item.key)),
    [favorites],
  );

  const unfavoritedRecipes = useMemo(
    () =>
      visibleRecipes.filter(
        (recipe) => !favoriteKeySet.has(`${recipe.type}:${recipe.id}`),
      ),
    [favoriteKeySet, visibleRecipes],
  );

  const buttonRadius = responsiveSize(12, { min: 10, max: 14 });

  return (
    <ScreenView scrollable padding>
      <View
        testID="favorites-screen"
        style={{ direction: isRTL ? "rtl" : "ltr" }}
        className="gap-4 pb-10"
      >
        <View className="gap-1">
          <Text className="text-2xl font-bold text-zinc-900 dark:text-white">
            {t("favorites.title")}
          </Text>
          <Text className="text-sm text-zinc-600 dark:text-zinc-300">
            {t("favorites.intro")}
          </Text>
        </View>

        {notice ? (
          <View
            testID="favorites-notice"
            accessibilityRole="alert"
            className="flex-row items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 dark:border-emerald-800 dark:bg-emerald-950/40"
          >
            <Ionicons name="checkmark-circle" size={responsiveSize(18)} color="#059669" />
            <Text className="flex-1 text-sm text-emerald-900 dark:text-emerald-100">
              {notice}
            </Text>
          </View>
        ) : null}

        {errorMessage ? (
          <View
            testID="favorites-error"
            accessibilityRole="alert"
            className="rounded-xl border border-red-300 bg-red-50 p-3 dark:border-red-800 dark:bg-red-950/40"
          >
            <Text className="text-sm font-semibold text-red-800 dark:text-red-200">
              {t("favorites.errors.operationFailed")}
            </Text>
            <Text className="mt-0.5 text-xs text-red-700 dark:text-red-300">
              {errorMessage}
            </Text>
          </View>
        ) : null}

        {undoRecord ? (
          <View
            testID="favorites-undo-banner"
            className="flex-row items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3 dark:border-amber-800 dark:bg-amber-950/40"
          >
            <Text className="flex-1 text-sm text-amber-900 dark:text-amber-100">
              {t("favorites.messages.removed", {
                name: displayName(undoRecord),
              })}
            </Text>
            <Pressable
              testID="favorites-undo"
              accessibilityRole="button"
              accessibilityLabel={t("favorites.actions.undo")}
              onPress={handleUndo}
              className="rounded-lg bg-amber-600 px-3 py-2"
            >
              <Text className="text-xs font-bold text-white">
                {t("favorites.actions.undo")}
              </Text>
            </Pressable>
          </View>
        ) : null}

        <View className="flex-row gap-2">
          {(["food", "drink"] as const).map((key) => {
            const active = tab === key;
            return (
              <Pressable
                key={key}
                testID={`favorites-tab-${key}`}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                accessibilityLabel={t(`favorites.tabs.${key}`)}
                onPress={() => {
                  setTab(key);
                  setFilter("all");
                  setUndoRecord(null);
                }}
                className={`flex-1 flex-row items-center justify-center gap-2 rounded-2xl border px-3 py-2.5 ${
                  active
                    ? "border-emerald-500 bg-emerald-50 dark:border-emerald-500 dark:bg-emerald-950/40"
                    : "border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900"
                }`}
              >
                <Ionicons
                  name={key === "food" ? "restaurant-outline" : "cafe-outline"}
                  size={responsiveSize(17)}
                  color={active ? "#059669" : "#64748B"}
                />
                <Text
                  className={`text-sm font-bold ${
                    active
                      ? "text-emerald-800 dark:text-emerald-200"
                      : "text-zinc-700 dark:text-zinc-200"
                  }`}
                >
                  {t(`favorites.tabs.${key}`)}
                </Text>
                <Text
                  testID={`favorites-count-${key}`}
                  className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                    active
                      ? "bg-emerald-600 text-white"
                      : "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
                  }`}
                >
                  {counts[key]}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View className="flex-row flex-wrap gap-2">
          <Pressable
            testID="favorites-add-button"
            accessibilityRole="button"
            accessibilityLabel={t("favorites.actions.addFromCatalog")}
            onPress={() => setPickerOpen(true)}
            className="flex-1 flex-row items-center justify-center gap-2 bg-emerald-600 px-3 py-3"
            style={{ borderRadius: buttonRadius }}
          >
            <Ionicons name="search" size={responsiveSize(17)} color="#FFFFFF" />
            <Text className="text-sm font-bold text-white">
              {t("favorites.actions.addFromCatalog")}
            </Text>
          </Pressable>
          <Pressable
            testID="favorites-build-meal"
            accessibilityRole="button"
            accessibilityLabel={t("favorites.actions.buildMeal")}
            onPress={() => openBuilder("food")}
            className="flex-1 flex-row items-center justify-center gap-2 border border-zinc-300 bg-white px-3 py-3 dark:border-zinc-700 dark:bg-zinc-900"
            style={{ borderRadius: buttonRadius }}
          >
            <Ionicons name="add-circle-outline" size={responsiveSize(17)} color="#059669" />
            <Text className="text-sm font-bold text-zinc-800 dark:text-zinc-100">
              {t("favorites.actions.buildMeal")}
            </Text>
          </Pressable>
          <Pressable
            testID="favorites-build-drink"
            accessibilityRole="button"
            accessibilityLabel={t("favorites.actions.buildDrink")}
            onPress={() => openBuilder("drink")}
            className="flex-1 flex-row items-center justify-center gap-2 border border-zinc-300 bg-white px-3 py-3 dark:border-zinc-700 dark:bg-zinc-900"
            style={{ borderRadius: buttonRadius }}
          >
            <Ionicons name="cafe-outline" size={responsiveSize(17)} color="#059669" />
            <Text className="text-sm font-bold text-zinc-800 dark:text-zinc-100">
              {t("favorites.actions.buildDrink")}
            </Text>
          </Pressable>
        </View>

        <View className="gap-1.5">
          <Text className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
            {t("favorites.filters.label")}
          </Text>
          <View className="flex-row flex-wrap gap-2">
            {FILTER_TAGS.map((tag) => {
              const selected = filter === tag;
              return (
                <Pressable
                  key={tag}
                  testID={`favorites-filter-${tag}`}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  accessibilityLabel={t(`favorites.filters.${tag}`)}
                  onPress={() => setFilter(tag)}
                  className={`rounded-full border px-3 py-1.5 ${
                    selected
                      ? "border-emerald-500 bg-emerald-50 dark:border-emerald-500 dark:bg-emerald-950/50"
                      : "border-zinc-200 bg-white dark:border-zinc-700 dark:bg-zinc-900"
                  }`}
                >
                  <Text
                    className={`text-xs font-semibold ${
                      selected
                        ? "text-emerald-800 dark:text-emerald-200"
                        : "text-zinc-600 dark:text-zinc-300"
                    }`}
                  >
                    {t(`favorites.filters.${tag}`)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {visibleFavorites.length === 0 && unfavoritedRecipes.length === 0 ? (
          <View className="items-center gap-2 rounded-2xl border border-dashed border-zinc-300 p-6 dark:border-zinc-700">
            <Ionicons name="heart-outline" size={responsiveSize(30)} color="#94A3B8" />
            <Text className="text-center text-sm text-zinc-500 dark:text-zinc-400">
              {filter === "all"
                ? t(`favorites.empty.${tab}`)
                : t("favorites.empty.filtered")}
            </Text>
          </View>
        ) : null}

        <View className="gap-2">
          {visibleFavorites.map((record) => {
            const recipe = record.recipeId
              ? recipes.find((item) => item.id === record.recipeId)
              : undefined;
            return (
              <FavoriteRow
                key={record.key}
                record={record}
                title={displayName(record)}
                recipe={recipe}
                isRTL={isRTL}
                onRemove={() => handleRemove(record)}
                onToggleTag={(tag) => handleToggleTag(record, tag)}
                onEdit={
                  recipe
                    ? () => openBuilder(record.type, recipe.id)
                    : undefined
                }
                onDuplicate={
                  recipe ? () => handleDuplicate(recipe) : undefined
                }
                onOpen={() =>
                  recipe
                    ? openBuilder(record.type, recipe.id)
                    : router.push({
                        pathname: "/foodDetail",
                        params: { foodId: record.itemId },
                      })
                }
              />
            );
          })}
        </View>

        {unfavoritedRecipes.length > 0 ? (
          <View className="gap-2">
            <Text className="text-sm font-bold text-zinc-800 dark:text-zinc-100">
              {t("favorites.customRecipes.title")}
            </Text>
            {unfavoritedRecipes.map((recipe) => (
              <View
                key={recipe.id}
                testID={`favorite-recipe-${recipe.id}`}
                className="gap-2 rounded-2xl border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900"
              >
                <Text className="text-sm font-semibold text-zinc-900 dark:text-white">
                  {recipe.name}
                </Text>
                <Text className="text-xs text-zinc-500 dark:text-zinc-400">
                  {t("favorites.row.macrosServing", {
                    energy: Math.round(recipe.macroSnapshot.perServing.energy),
                    protein: recipe.macroSnapshot.perServing.protein,
                    carbs: recipe.macroSnapshot.perServing.carbohydrate,
                    fat: recipe.macroSnapshot.perServing.fat,
                  })}
                </Text>
                <View className="flex-row flex-wrap gap-2">
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t("favorites.actions.edit")}
                    onPress={() => openBuilder(recipe.type, recipe.id)}
                    className="rounded-lg border border-zinc-200 px-3 py-1.5 dark:border-zinc-700"
                  >
                    <Text className="text-xs font-semibold text-zinc-700 dark:text-zinc-200">
                      {t("favorites.actions.edit")}
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t("favorites.actions.duplicate")}
                    onPress={() => handleDuplicate(recipe)}
                    className="rounded-lg border border-zinc-200 px-3 py-1.5 dark:border-zinc-700"
                  >
                    <Text className="text-xs font-semibold text-zinc-700 dark:text-zinc-200">
                      {t("favorites.actions.duplicate")}
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t("favorites.actions.restoreFavorite")}
                    onPress={() => {
                      const outcome = addFavorite(
                        recipe.type,
                        favoriteInputFromFood(
                          {
                            id: recipe.id,
                            name: recipe.name,
                            name_en: recipe.name,
                            name_ar: recipe.name,
                            energy: recipe.macroSnapshot.perServing.energy,
                            protein: recipe.macroSnapshot.perServing.protein,
                            carbohydrate: recipe.macroSnapshot.perServing.carbohydrate,
                            fat: recipe.macroSnapshot.perServing.fat,
                            categoryId: 0,
                            category: "Custom",
                          },
                        ),
                        { source: "custom", recipeId: recipe.id },
                      );
                      if (!outcome.ok && !outcome.locked) {
                        setErrorMessage(outcome.error ?? "favorites_write_failed");
                      }
                    }}
                    className="rounded-lg bg-emerald-600 px-3 py-1.5"
                  >
                    <Text className="text-xs font-semibold text-white">
                      {t("favorites.actions.restoreFavorite")}
                    </Text>
                  </Pressable>
                </View>
              </View>
            ))}
          </View>
        ) : null}
      </View>

      <CatalogPickerModal
        visible={pickerOpen}
        mode={tab}
        title={t(
          tab === "drink"
            ? "favorites.picker.titleDrink"
            : "favorites.picker.titleFood",
        )}
        onSelect={handlePick}
        onClose={() => setPickerOpen(false)}
      />
    </ScreenView>
  );
}

const FavoriteRow: React.FC<{
  record: FavoriteRecord;
  title: string;
  recipe?: CustomRecipe;
  isRTL: boolean;
  onRemove: () => void;
  onToggleTag: (tag: FavoriteTag) => void;
  onEdit?: () => void;
  onDuplicate?: () => void;
  onOpen: () => void;
}> = ({
  record,
  title,
  recipe,
  isRTL,
  onRemove,
  onToggleTag,
  onEdit,
  onDuplicate,
  onOpen,
}) => {
  const { t } = useTranslation();
  const { responsiveSize } = useProportionalScale();
  const isCustom = Boolean(recipe || record.source === "custom");
  return (
    <View
      testID={`favorite-row-${record.key}`}
      className="gap-2 rounded-2xl border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900"
      style={{ direction: isRTL ? "rtl" : "ltr" }}
    >
      <View className="flex-row items-start justify-between gap-2">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={title}
          onPress={onOpen}
          className="min-w-0 flex-1"
        >
          <Text
            numberOfLines={2}
            className="text-sm font-bold text-zinc-900 dark:text-white"
            style={{ textAlign: isRTL ? "right" : "left" }}
          >
            {title}
          </Text>
          <Text
            className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400"
            style={{ textAlign: isRTL ? "right" : "left" }}
          >
            {record.source === "custom"
              ? t("favorites.row.macrosServing", {
                  energy: Math.round(record.energy),
                  protein: record.protein,
                  carbs: record.carbohydrate,
                  fat: record.fat,
                })
              : t("favorites.row.macrosPer100", {
                  energy: Math.round(record.energy),
                  protein: record.protein,
                  carbs: record.carbohydrate,
                  fat: record.fat,
                })}
          </Text>
        </Pressable>
        <Pressable
          testID={`favorites-remove-${record.key}`}
          accessibilityRole="button"
          accessibilityLabel={t("favorites.actions.remove", { name: title })}
          hitSlop={8}
          onPress={onRemove}
          className="h-9 w-9 items-center justify-center rounded-full bg-rose-50 dark:bg-rose-950/40"
        >
          <Ionicons name="heart-dislike-outline" size={responsiveSize(19)} color="#E11D48" />
        </Pressable>
      </View>

      <View className="flex-row flex-wrap items-center gap-1.5">
        {(["quick", "staple"] as const).map((tag) => {
          const selected = record.tags.includes(tag);
          return (
            <Pressable
              key={tag}
              testID={`favorites-tag-${record.key}-${tag}`}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              accessibilityLabel={t(
                selected ? "favorites.actions.removeTag" : "favorites.actions.addTag",
                { tag: t(`favorites.filters.${tag}`) },
              )}
              onPress={() => onToggleTag(tag)}
              className={`rounded-full border px-2.5 py-1 ${
                selected
                  ? "border-emerald-500 bg-emerald-50 dark:border-emerald-500 dark:bg-emerald-950/50"
                  : "border-zinc-200 dark:border-zinc-700"
              }`}
            >
              <Text
                className={`text-[11px] font-semibold ${
                  selected
                    ? "text-emerald-800 dark:text-emerald-200"
                    : "text-zinc-600 dark:text-zinc-300"
                }`}
              >
                {t(`favorites.filters.${tag}`)}
              </Text>
            </Pressable>
          );
        })}
        {isCustom ? (
          <Text className="rounded-full bg-sky-100 px-2 py-1 text-[11px] font-semibold text-sky-800 dark:bg-sky-900/50 dark:text-sky-200">
            {t("favorites.badges.custom")}
          </Text>
        ) : null}
      </View>

      {isCustom ? (
        <View className="flex-row flex-wrap gap-2">
          {onEdit ? (
            <Pressable
              testID={`favorites-edit-${record.key}`}
              accessibilityRole="button"
              accessibilityLabel={t("favorites.actions.edit")}
              onPress={onEdit}
              className="rounded-lg border border-zinc-200 px-3 py-1.5 dark:border-zinc-700"
            >
              <Text className="text-xs font-semibold text-zinc-700 dark:text-zinc-200">
                {t("favorites.actions.edit")}
              </Text>
            </Pressable>
          ) : null}
          {onDuplicate ? (
            <Pressable
              testID={`favorites-duplicate-${record.key}`}
              accessibilityRole="button"
              accessibilityLabel={t("favorites.actions.duplicate")}
              onPress={onDuplicate}
              className="rounded-lg border border-zinc-200 px-3 py-1.5 dark:border-zinc-700"
            >
              <Text className="text-xs font-semibold text-zinc-700 dark:text-zinc-200">
                {t("favorites.actions.duplicate")}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
};
