import { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useModeTokens } from "@/src/modes/useModeTokens";
import { useProportionalScale } from "@/src/utils/scaling";
import {
  getDishRecipeComponentPath,
  getDishRecipeIngredientId,
  type DishRecipeComponent,
  type PreparationState,
} from "@/src/utils/dishCatalog/recipeNutrition";
import DishRecipeComponentChildren from "./DishRecipeComponentChildren";
import DishRecipeComponentSource from "./DishRecipeComponentSource";
import DishRecipePreparationPicker from "./DishRecipePreparationPicker";

interface DishRecipeComponentRowProps {
  component: DishRecipeComponent;
  isArabic: boolean;
  componentPath?: string;
  onChangeGrams: (ingredientId: string, grams: number) => void;
  onChangePreparation: (
    ingredientId: string,
    state: PreparationState,
  ) => void;
  onRemove: (ingredientId: string) => void;
  onInvalid: () => void;
}

const formatGrams = (grams: number): string =>
  new Intl.NumberFormat("en", { maximumFractionDigits: 3 }).format(grams);

const DishRecipeComponentRow = ({
  component,
  isArabic,
  componentPath,
  onChangeGrams,
  onChangePreparation,
  onRemove,
  onInvalid,
}: DishRecipeComponentRowProps) => {
  const { t } = useTranslation();
  const tokens = useModeTokens();
  const { responsiveSize } = useProportionalScale();
  const ingredientId = getDishRecipeIngredientId(component);
  const ingredientPath = componentPath ?? getDishRecipeComponentPath(component);
  const name = isArabic ? component.nameAr : component.nameEn;
  const [gramsText, setGramsText] = useState(formatGrams(component.batchGrams));
  const bodySize = responsiveSize(14, { min: 13, max: 18 }) * tokens.fontScale;
  const controlSize = Math.max(
    tokens.targetSize,
    responsiveSize(44, { min: 44, max: 56 }),
  );

  const commitGrams = () => {
    const grams = Number(gramsText.replace(",", "."));
    if (!gramsText.trim() || !Number.isFinite(grams) || grams < 0) {
      setGramsText(formatGrams(component.batchGrams));
      onInvalid();
      return;
    }
    onChangeGrams(ingredientPath, grams);
  };

  return (
    <View
      className="border border-zinc-300 dark:border-zinc-700"
      style={{
        borderRadius: responsiveSize(10, { min: 8, max: 14 }),
        gap: tokens.spacing.sm,
        padding: tokens.spacing.md,
      }}
    >
      <Text
        className="font-semibold text-zinc-900 dark:text-zinc-100"
        style={{ fontSize: bodySize }}
      >
        {name}
      </Text>
      {component.isFryingOilAbsorbed ? (
        <Text
          className="text-amber-800 dark:text-amber-200"
          style={{ fontSize: bodySize * 0.9 }}
        >
          {t("dishCatalog.recipe.absorbedOil")}
        </Text>
      ) : null}
      {component.cookingState ? (
        <Text
          className="text-zinc-600 dark:text-zinc-300"
          style={{ fontSize: bodySize * 0.9 }}
        >
          {t(`dishCatalog.recipe.states.${component.cookingState}`)}
        </Text>
      ) : null}
      <View
        style={{
          alignItems: "center",
          flexDirection: "row",
          flexWrap: "wrap",
          gap: tokens.spacing.sm,
        }}
      >
        <Pressable
          accessibilityLabel={t("dishCatalog.recipe.decreaseWeight", { name })}
          accessibilityRole="button"
          onPress={() =>
            onChangeGrams(
              ingredientPath,
              Math.max(0, component.batchGrams - component.uiBounds.step_grams),
            )
          }
          style={{
            alignItems: "center",
            borderColor: "#a1a1aa",
            borderRadius: responsiveSize(8, { min: 6, max: 12 }),
            borderWidth: 1,
            height: controlSize,
            justifyContent: "center",
            width: controlSize,
          }}
        >
          <Text className="text-zinc-900 dark:text-zinc-100" style={{ fontSize: bodySize }}>
            {t("dishCatalog.recipe.decreaseSymbol")}
          </Text>
        </Pressable>
        <TextInput
          key={`${ingredientId}:${component.batchGrams}`}
          accessibilityLabel={t("dishCatalog.recipe.ingredientWeightLabel", {
            name,
          })}
          keyboardType="decimal-pad"
          onChangeText={setGramsText}
          onEndEditing={commitGrams}
          selectTextOnFocus
          style={{
            borderColor: "#a1a1aa",
            borderRadius: responsiveSize(8, { min: 6, max: 12 }),
            borderWidth: 1,
            color: tokens.isDark ? "#f4f4f5" : "#18181b",
            fontSize: bodySize,
            minHeight: controlSize,
            paddingHorizontal: tokens.spacing.sm,
            textAlign: "center",
            width: responsiveSize(110, { min: 90, max: 140 }),
          }}
          value={gramsText}
        />
        <Text
          className="text-zinc-700 dark:text-zinc-200"
          style={{ fontSize: bodySize }}
        >
          {t("dishCatalog.recipe.gramsUnit")}
        </Text>
        <Pressable
          accessibilityLabel={t("dishCatalog.recipe.increaseWeight", { name })}
          accessibilityRole="button"
          onPress={() =>
            onChangeGrams(
              ingredientPath,
              component.batchGrams + component.uiBounds.step_grams,
            )
          }
          style={{
            alignItems: "center",
            borderColor: "#a1a1aa",
            borderRadius: responsiveSize(8, { min: 6, max: 12 }),
            borderWidth: 1,
            height: controlSize,
            justifyContent: "center",
            width: controlSize,
          }}
        >
          <Text className="text-zinc-900 dark:text-zinc-100" style={{ fontSize: bodySize }}>
            {t("dishCatalog.recipe.increaseSymbol")}
          </Text>
        </Pressable>
        <Text
          className="text-zinc-700 dark:text-zinc-200"
          style={{ fontSize: bodySize }}
        >
          {t("dishCatalog.recipe.ingredientShare", {
            share: formatGrams(component.sharePct),
          })}
        </Text>
      </View>
      <DishRecipeComponentSource
        component={component}
        bodySize={bodySize}
        lineHeightScale={tokens.lineHeightScale}
      />
      <DishRecipePreparationPicker
        component={component}
        name={name}
        onChange={(state) => onChangePreparation(ingredientPath, state)}
      />
      <Pressable
        accessibilityLabel={t("dishCatalog.recipe.removeIngredient", { name })}
        accessibilityRole="button"
        onPress={() => onRemove(ingredientPath)}
        style={{
          alignItems: "center",
          borderColor: "#a1a1aa",
          borderRadius: responsiveSize(8, { min: 6, max: 12 }),
          borderWidth: 1,
          justifyContent: "center",
          minHeight: controlSize,
          paddingHorizontal: tokens.spacing.md,
        }}
      >
        <Text className="text-zinc-800 dark:text-zinc-100" style={{ fontSize: bodySize }}>
          {t("dishCatalog.recipe.removeIngredient", { name })}
        </Text>
      </Pressable>
      {component.subDish?.components.length ? (
        <DishRecipeComponentChildren
          components={component.subDish.components}
          parentName={name}
          parentPath={ingredientPath}
          renderChild={(child, path) => (
            <DishRecipeComponentRow
              key={path}
              component={child}
              componentPath={path}
              isArabic={isArabic}
              onChangeGrams={onChangeGrams}
              onChangePreparation={onChangePreparation}
              onRemove={onRemove}
              onInvalid={onInvalid}
            />
          )}
        />
      ) : null}
    </View>
  );
};

export default DishRecipeComponentRow;
