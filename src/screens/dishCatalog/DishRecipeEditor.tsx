import { useMemo } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useModeTokens } from "@/src/modes/useModeTokens";
import { useProportionalScale } from "@/src/utils/scaling";
import type { DishCatalogItem } from "@/src/utils/dishCatalog/catalogData";
import { getDishRecipe } from "@/src/utils/dishCatalog/recipeNutrition";
import DishRecipeEditorControls from "./DishRecipeEditorControls";
import DishRecipeNutritionPanel from "./DishRecipeNutritionPanel";
import useDishRecipeEditorState from "./useDishRecipeEditorState";

interface DishRecipeEditorProps {
  dish: DishCatalogItem;
}

const DishRecipeEditor = ({ dish }: DishRecipeEditorProps) => {
  const { t, i18n } = useTranslation();
  const tokens = useModeTokens();
  const { responsiveSize } = useProportionalScale();
  const isArabic =
    i18n.resolvedLanguage?.startsWith("ar") ?? i18n.language.startsWith("ar");
  const recipe = useMemo(() => getDishRecipe(dish.dishId), [dish.dishId]);
  const editor = useDishRecipeEditorState(recipe);
  const bodySize = responsiveSize(14, { min: 13, max: 18 }) * tokens.fontScale;
  const titleSize = responsiveSize(18, { min: 16, max: 23 }) * tokens.fontScale;
  const cardRadius = responsiveSize(14, { min: 10, max: 20 });

  if (!recipe) {
    return (
      <View
        className="bg-zinc-100 dark:bg-zinc-900"
        style={{
          borderRadius: cardRadius,
          gap: tokens.spacing.sm,
          padding: tokens.spacing.md,
        }}
      >
        <Text
          className="font-bold text-zinc-900 dark:text-zinc-100"
          style={{ fontSize: titleSize }}
        >
          {t("dishCatalog.recipe.title")}
        </Text>
        <Text
          className="text-zinc-700 dark:text-zinc-200"
          style={{
            fontSize: bodySize,
            lineHeight: bodySize * tokens.lineHeightScale,
          }}
        >
          {t("dishCatalog.recipe.noVerifiedBreakdown")}
        </Text>
      </View>
    );
  }

  return (
    <View
      className="bg-zinc-100 dark:bg-zinc-900"
      style={{
        borderRadius: cardRadius,
        gap: tokens.spacing.md,
        padding: tokens.spacing.md,
      }}
    >
      <Text
        accessibilityRole="header"
        className="font-bold text-zinc-900 dark:text-zinc-100"
        style={{
          fontSize: titleSize,
          lineHeight: titleSize * tokens.lineHeightScale,
        }}
      >
        {t("dishCatalog.recipe.title")}
      </Text>
      <Text
        className="text-zinc-700 dark:text-zinc-200"
        style={{
          fontSize: bodySize,
          lineHeight: bodySize * tokens.lineHeightScale,
        }}
      >
        {t("dishCatalog.recipe.inputBasisNotice")}
      </Text>
      <Text
        className="text-zinc-600 dark:text-zinc-300"
        style={{
          fontSize: bodySize * 0.9,
          lineHeight: bodySize * tokens.lineHeightScale,
        }}
      >
        {t("dishCatalog.recipe.editSessionNotice")}
      </Text>
      {recipe.components.length === 0 ? (
        <Text
          className="text-zinc-600 dark:text-zinc-300"
          style={{
            fontSize: bodySize,
            lineHeight: bodySize * tokens.lineHeightScale,
          }}
        >
          {t("dishCatalog.recipe.catalogOnlyNotice")}
        </Text>
      ) : null}

      <DishRecipeEditorControls
        components={editor.components}
        ingredientLibrary={editor.ingredientLibrary}
        isArabic={isArabic}
        editFailed={editor.editFailed}
        addFailed={editor.addFailed}
        onChangeGrams={editor.changeGrams}
        onChangePreparation={editor.changePreparation}
        onRemove={editor.removeIngredient}
        onAdd={editor.addIngredient}
        onReset={editor.reset}
        onInvalid={editor.onInvalid}
      />
      {editor.loading ? (
        <ActivityIndicator
          accessibilityLabel={t("dishCatalog.recipe.loadingNutrition")}
          color={tokens.isDark ? "#d4d4d8" : "#52525b"}
        />
      ) : editor.loadFailed ? (
        <Text
          className="text-amber-800 dark:text-amber-200"
          style={{
            fontSize: bodySize,
            lineHeight: bodySize * tokens.lineHeightScale,
          }}
        >
          {t("dishCatalog.recipe.loadFailed")}
        </Text>
      ) : (
        <DishRecipeNutritionPanel
          components={editor.components}
          nutrition={editor.nutrition}
        />
      )}
    </View>
  );
};

export default DishRecipeEditor;
