import React from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import ScreenView from "@/src/components/ScreenView";
import { useProportionalScale } from "@/src/utils/scaling";
import type { FavoriteRecord } from "@/src/utils/favorites";
import type { CustomRecipe } from "@/src/utils/customRecipes";
import {
  openFavoriteBuilder,
  openFavoriteDetail,
  resolveDisplayName,
  type TabKey,
} from "./favoritesHelpers";
import { restoreRecipeFavorite } from "./restoreRecipeFavorite";
import { useFavoriteRecordActions } from "./useFavoriteRecordActions";
import { useFavoriteWriteActions } from "./useFavoriteWriteActions";
import { useFavoritesData } from "./useFavoritesData";
import { FavoritesActionButtons } from "./components/FavoritesActionButtons";
import { FavoritesBanners } from "./components/FavoritesBanners";
import { FavoritesCatalogPicker } from "./components/FavoritesCatalogPicker";
import { FavoritesEmptyState } from "./components/FavoritesEmptyState";
import { FavoritesFilterBar } from "./components/FavoritesFilterBar";
import { FavoritesList } from "./components/FavoritesList";
import { FavoritesTabBar } from "./components/FavoritesTabBar";
import { UnfavoritedRecipesSection } from "./components/UnfavoritedRecipesSection";

export default function FavoritesScreen() {
  const { t, i18n } = useTranslation();
  const { responsiveSize } = useProportionalScale();
  const language = i18n.resolvedLanguage ?? i18n.language ?? "ar";
  const isRTL = i18n.dir(language) === "rtl";
  const isAr = language.startsWith("ar");
  const data = useFavoritesData();
  const displayName = (item: {
    name?: string;
    name_en?: string;
    name_ar?: string;
    id?: string;
  }) => resolveDisplayName(item, isAr);
  const writeActions = useFavoriteWriteActions({
    tab: data.tab,
    t,
    displayName,
    setErrorMessage: data.setErrorMessage,
    setNotice: data.setNotice,
    setPickerOpen: data.setPickerOpen,
  });
  const recordActions = useFavoriteRecordActions({
    undoRecord: data.undoRecord,
    setUndoRecord: data.setUndoRecord,
    setNotice: data.setNotice,
    setErrorMessage: data.setErrorMessage,
    t,
  });
  const handleSelectTab = (key: TabKey) => {
    data.setTab(key);
    data.setFilter("all");
    data.setUndoRecord(null);
  };
  const handleOpen = (record: FavoriteRecord, recipe?: CustomRecipe) => {
    if (recipe) openFavoriteBuilder(record.type, recipe.id);
    else openFavoriteDetail(record.itemId);
  };
  const handleEdit = (record: FavoriteRecord, recipe: CustomRecipe) =>
    openFavoriteBuilder(record.type, recipe.id);
  const handleRestore = (recipe: CustomRecipe) =>
    restoreRecipeFavorite(recipe, data.setErrorMessage);
  const buttonRadius = responsiveSize(12, { min: 10, max: 14 });
  const isEmpty =
    data.visibleFavorites.length === 0 &&
    data.unfavoritedRecipes.length === 0;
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
        <FavoritesBanners
          notice={data.notice}
          errorMessage={data.errorMessage}
          undoRecord={data.undoRecord}
          isAr={isAr}
          onUndo={recordActions.handleUndo}
        />
        <FavoritesTabBar
          tab={data.tab}
          counts={data.counts}
          onSelectTab={handleSelectTab}
        />
        <FavoritesActionButtons
          buttonRadius={buttonRadius}
          onAddFromCatalog={() => data.setPickerOpen(true)}
          onBuildMeal={() => openFavoriteBuilder("food")}
          onBuildDrink={() => openFavoriteBuilder("drink")}
        />
        <FavoritesFilterBar
          filter={data.filter}
          onSetFilter={data.setFilter}
        />
        {isEmpty ? (
          <FavoritesEmptyState tab={data.tab} filter={data.filter} />
        ) : null}
        <FavoritesList
          visibleFavorites={data.visibleFavorites}
          recipes={data.recipes}
          isAr={isAr}
          isRTL={isRTL}
          onRemove={recordActions.handleRemove}
          onToggleTag={recordActions.handleToggleTag}
          onOpen={handleOpen}
          onEdit={handleEdit}
          onDuplicate={writeActions.handleDuplicate}
        />
        <UnfavoritedRecipesSection
          recipes={data.unfavoritedRecipes}
          onEdit={(recipe) =>
            openFavoriteBuilder(recipe.type, recipe.id)
          }
          onDuplicate={writeActions.handleDuplicate}
          onRestore={handleRestore}
        />
      </View>
      <FavoritesCatalogPicker
        visible={data.pickerOpen}
        tab={data.tab}
        onSelect={writeActions.handlePick}
        onClose={() => data.setPickerOpen(false)}
      />
    </ScreenView>
  );
}
