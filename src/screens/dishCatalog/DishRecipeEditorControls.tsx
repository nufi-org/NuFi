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

interface EditorActionButtonProps {
  label: string;
  onPress: () => void;
  expanded?: boolean;
}

interface IngredientGroupProps {
  title: string;
  components: readonly DishRecipeComponent[];
  allComponents: readonly DishRecipeComponent[];
  isArabic: boolean;
  onChangeGrams: (ingredientId: string, grams: number) => void;
  onChangePreparation: (
    ingredientId: string,
    state: PreparationState,
  ) => void;
  onRemove: (ingredientId: string) => void;
  onInvalid: () => void;
}

const EditorActionButton = ({
  label,
  onPress,
  expanded,
}: EditorActionButtonProps) => {
  const tokens = useModeTokens();
  const { responsiveSize } = useProportionalScale();
  const bodySize = responsiveSize(14, { min: 13, max: 18 }) * tokens.fontScale;
  const controlSize = Math.max(
    tokens.targetSize,
    responsiveSize(44, { min: 44, max: 56 }),
  );
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={expanded === undefined ? undefined : { expanded }}
      onPress={onPress}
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
        {label}
      </Text>
    </Pressable>
  );
};

const IngredientGroup = ({
  title,
  components,
  allComponents,
  isArabic,
  onChangeGrams,
  onChangePreparation,
  onRemove,
  onInvalid,
}: IngredientGroupProps) => {
  const tokens = useModeTokens();
  const { responsiveSize } = useProportionalScale();
  const bodySize = responsiveSize(14, { min: 13, max: 18 }) * tokens.fontScale;
  return (
    <>
      <Text
        className="font-semibold text-zinc-900 dark:text-zinc-100"
        style={{ fontSize: bodySize }}
      >
        {title}
      </Text>
      {components.map((component) => {
        const path = getDishRecipeComponentPath(
          component,
          "",
          allComponents.indexOf(component),
        );
        return (
          <DishRecipeComponentRow
            key={path}
            component={component}
            componentPath={path}
            isArabic={isArabic}
            onChangeGrams={onChangeGrams}
            onChangePreparation={onChangePreparation}
            onRemove={onRemove}
            onInvalid={onInvalid}
          />
        );
      })}
    </>
  );
};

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
  const bodySize = responsiveSize(14, { min: 13, max: 18 }) * tokens.fontScale;
  const [showIngredientPicker, setShowIngredientPicker] = useState(false);
  const baseIngredients = components.filter(
    (component) => !component.isFryingOilAbsorbed,
  );
  const absorbedOils = components.filter(
    (component) => component.isFryingOilAbsorbed,
  );
  const groupProps = {
    allComponents: components,
    isArabic,
    onChangeGrams,
    onChangePreparation,
    onRemove,
    onInvalid,
  };
  const errorText = t(
    addFailed
      ? "dishCatalog.recipe.addIngredientFailed"
      : "dishCatalog.recipe.invalidWeight",
  );

  return (
    <View style={{ gap: tokens.spacing.md }}>
      <IngredientGroup
        title={t("dishCatalog.recipe.baseIngredients")}
        components={baseIngredients}
        {...groupProps}
      />
      {absorbedOils.length > 0 ? (
        <IngredientGroup
          title={t("dishCatalog.recipe.absorbedOil")}
          components={absorbedOils}
          {...groupProps}
        />
      ) : null}

      <EditorActionButton
        label={t("dishCatalog.recipe.addIngredient")}
        expanded={showIngredientPicker}
        onPress={() => setShowIngredientPicker((current) => !current)}
      />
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

      <EditorActionButton
        label={t("dishCatalog.recipe.resetIngredients")}
        onPress={onReset}
      />

      {editFailed || addFailed ? (
        <Text
          className="text-amber-800 dark:text-amber-200"
          style={{ fontSize: bodySize }}
        >
          {errorText}
        </Text>
      ) : null}
    </View>
  );
};

export default DishRecipeEditorControls;
