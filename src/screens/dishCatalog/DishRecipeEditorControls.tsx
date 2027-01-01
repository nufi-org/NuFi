import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useModeTokens } from "@/src/modes/useModeTokens";
import { useProportionalScale } from "@/src/utils/scaling";
import {
  getDishRecipeComponentPath,
  type DishRecipeComponent,
  type DishRecipeIngredientLibraryItem,
  type PreparationState,
} from "@/src/utils/dishCatalog/recipeNutrition";
import DishRecipeComponentRow from "./DishRecipeComponentRow";
import DishRecipeIngredientPicker from "./DishRecipeIngredientPicker";

interface DishRecipeEditorControlsProps {
  components: readonly DishRecipeComponent[];
  ingredientLibrary: readonly DishRecipeIngredientLibraryItem[];
  isArabic: boolean;
  editFailed: boolean;
  addFailed: boolean;
  onChangeGrams: (ingredientId: string, grams: number) => void;
  onChangePreparation: (
    ingredientId: string,
    state: PreparationState,
  ) => void;
  onRemove: (ingredientId: string) => void;
  onAdd: (ingredient: DishRecipeIngredientLibraryItem) => Promise<boolean>;
  onReset: () => void;
  onInvalid: () => void;
}

const DishRecipeEditorControls = ({
  components,
  ingredientLibrary,
  isArabic,
  editFailed,
  addFailed,
  onChangeGrams,
  onChangePreparation,
  onRemove,
  onAdd,
  onReset,
  onInvalid,
}: DishRecipeEditorControlsProps) => {
  const { t } = useTranslation();
  const tokens = useModeTokens();
  const { responsiveSize } = useProportionalScale();
  const [showIngredientPicker, setShowIngredientPicker] = useState(false);
  const bodySize = responsiveSize(14, { min: 13, max: 18 }) * tokens.fontScale;
  const controlSize = Math.max(
    tokens.targetSize,
    responsiveSize(44, { min: 44, max: 56 }),
  );
  const baseIngredients = components.filter(
    (component) => !component.isFryingOilAbsorbed,
  );
  const absorbedOils = components.filter(
    (component) => component.isFryingOilAbsorbed,
  );

  const renderIngredient = (component: DishRecipeComponent) => (
    <DishRecipeComponentRow
      key={getDishRecipeComponentPath(
        component,
        "",
        components.indexOf(component),
      )}
      component={component}
      componentPath={getDishRecipeComponentPath(
        component,
        "",
        components.indexOf(component),
      )}
      isArabic={isArabic}
      onChangeGrams={onChangeGrams}
      onChangePreparation={onChangePreparation}
      onRemove={onRemove}
      onInvalid={onInvalid}
    />
  );

  return (
    <View style={{ gap: tokens.spacing.md }}>
      <Text
        className="font-semibold text-zinc-900 dark:text-zinc-100"
        style={{ fontSize: bodySize }}
      >
        {t("dishCatalog.recipe.baseIngredients")}
      </Text>
      {baseIngredients.map(renderIngredient)}
      {absorbedOils.length > 0 ? (
        <>
          <Text
            className="font-semibold text-zinc-900 dark:text-zinc-100"
            style={{ fontSize: bodySize }}
          >
            {t("dishCatalog.recipe.absorbedOil")}
          </Text>
          {absorbedOils.map(renderIngredient)}
        </>
      ) : null}

      <Pressable
        accessibilityLabel={t("dishCatalog.recipe.addIngredient")}
        accessibilityRole="button"
        accessibilityState={{ expanded: showIngredientPicker }}
        onPress={() => setShowIngredientPicker((current) => !current)}
        style={{
          alignItems: "center",
          borderColor: tokens.isDark ? "#71717a" : "#a1a1aa",
          borderRadius: responsiveSize(8, { min: 6, max: 12 }),
          borderWidth: 1,
          justifyContent: "center",
          minHeight: controlSize,
          paddingHorizontal: tokens.spacing.md,
        }}
      >
        <Text
          className="text-zinc-800 dark:text-zinc-100"
          style={{ fontSize: bodySize }}
        >
          {t("dishCatalog.recipe.addIngredient")}
        </Text>
      </Pressable>
      {showIngredientPicker ? (
        <DishRecipeIngredientPicker
          ingredients={ingredientLibrary}
          onSelect={(ingredient) => {
            void onAdd(ingredient).then((added) => {
              if (added) setShowIngredientPicker(false);
            });
          }}
        />
      ) : null}

      <Pressable
        accessibilityLabel={t("dishCatalog.recipe.resetIngredients")}
        accessibilityRole="button"
        onPress={onReset}
        style={{
          alignItems: "center",
          borderColor: tokens.isDark ? "#71717a" : "#a1a1aa",
          borderRadius: responsiveSize(8, { min: 6, max: 12 }),
          borderWidth: 1,
          justifyContent: "center",
          minHeight: controlSize,
          paddingHorizontal: tokens.spacing.md,
        }}
      >
        <Text
          className="text-zinc-800 dark:text-zinc-100"
          style={{ fontSize: bodySize }}
        >
          {t("dishCatalog.recipe.resetIngredients")}
        </Text>
      </Pressable>

      {editFailed || addFailed ? (
        <Text
          className="text-amber-800 dark:text-amber-200"
          style={{ fontSize: bodySize }}
        >
          {t(
            addFailed
              ? "dishCatalog.recipe.addIngredientFailed"
              : "dishCatalog.recipe.invalidWeight",
          )}
        </Text>
      ) : null}
    </View>
  );
};

export default DishRecipeEditorControls;
