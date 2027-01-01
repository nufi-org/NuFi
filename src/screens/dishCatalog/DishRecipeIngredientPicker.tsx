import { useMemo, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useModeTokens } from "@/src/modes/useModeTokens";
import { useProportionalScale } from "@/src/utils/scaling";
import type { DishRecipeIngredientLibraryItem } from "@/src/utils/dishCatalog/recipeNutrition";

interface DishRecipeIngredientPickerProps {
  ingredients: readonly DishRecipeIngredientLibraryItem[];
  onSelect: (ingredient: DishRecipeIngredientLibraryItem) => void;
}

interface IngredientOptionProps {
  ingredient: DishRecipeIngredientLibraryItem;
  isArabic: boolean;
  bodySize: number;
  onSelect: (ingredient: DishRecipeIngredientLibraryItem) => void;
}

const ingredientMatches = (
  ingredient: DishRecipeIngredientLibraryItem,
  trimmedQuery: string,
  normalizedQuery: string,
): boolean => {
  if (ingredient.nameEn.toLocaleLowerCase().includes(normalizedQuery)) {
    return true;
  }
  if (ingredient.nameAr.includes(trimmedQuery)) return true;
  return ingredient.canonicalKey.toLocaleLowerCase().includes(normalizedQuery);
};

const filterIngredientMatches = (
  ingredients: readonly DishRecipeIngredientLibraryItem[],
  query: string,
): DishRecipeIngredientLibraryItem[] => {
  const trimmedQuery = query.trim();
  const normalizedQuery = trimmedQuery.toLocaleLowerCase();
  if (normalizedQuery.length === 0) {
    return ingredients.slice(0, 8);
  }
  return ingredients
    .filter((ingredient) =>
      ingredientMatches(ingredient, trimmedQuery, normalizedQuery),
    )
    .slice(0, 8);
};

const IngredientOption = ({
  ingredient,
  isArabic,
  bodySize,
  onSelect,
}: IngredientOptionProps) => {
  const { t } = useTranslation();
  const tokens = useModeTokens();
  const { responsiveSize } = useProportionalScale();
  const name = isArabic ? ingredient.nameAr : ingredient.nameEn;
  return (
    <Pressable
      accessibilityLabel={t("dishCatalog.recipe.addIngredientNamed", { name })}
      accessibilityRole="button"
      onPress={() => onSelect(ingredient)}
      style={{
        borderColor: tokens.isDark ? "#52525b" : "#d4d4d8",
        borderRadius: responsiveSize(8, { min: 6, max: 12 }),
        borderWidth: 1,
        justifyContent: "center",
        minHeight: Math.max(
          tokens.targetSize,
          responsiveSize(44, { min: 44, max: 56 }),
        ),
        paddingHorizontal: tokens.spacing.md,
      }}
    >
      <Text
        className="text-zinc-800 dark:text-zinc-100"
        style={{ fontSize: bodySize }}
      >
        {name}
      </Text>
    </Pressable>
  );
};

const DishRecipeIngredientPicker = ({
  ingredients,
  onSelect,
}: DishRecipeIngredientPickerProps) => {
  const { t, i18n } = useTranslation();
  const tokens = useModeTokens();
  const { responsiveSize } = useProportionalScale();
  const [query, setQuery] = useState("");
  const isArabic =
    i18n.resolvedLanguage?.startsWith("ar") ?? i18n.language.startsWith("ar");
  const bodySize = responsiveSize(14, { min: 13, max: 18 }) * tokens.fontScale;
  const matches = useMemo(
    () => filterIngredientMatches(ingredients, query),
    [ingredients, query],
  );

  return (
    <View
      className="border border-zinc-300 dark:border-zinc-700"
      style={{
        borderRadius: responsiveSize(10, { min: 8, max: 14 }),
        gap: tokens.spacing.sm,
        padding: tokens.spacing.md,
      }}
    >
      <TextInput
        accessibilityLabel={t("dishCatalog.recipe.searchIngredients")}
        onChangeText={setQuery}
        placeholder={t("dishCatalog.recipe.searchIngredients")}
        placeholderTextColor={tokens.isDark ? "#a1a1aa" : "#71717a"}
        style={{
          borderColor: "#a1a1aa",
          borderRadius: responsiveSize(8, { min: 6, max: 12 }),
          borderWidth: 1,
          color: tokens.isDark ? "#f4f4f5" : "#18181b",
          fontSize: bodySize,
          minHeight: Math.max(
            tokens.targetSize,
            responsiveSize(44, { min: 44, max: 56 }),
          ),
          paddingHorizontal: tokens.spacing.md,
          textAlign: isArabic ? "right" : "left",
        }}
        value={query}
      />
      {matches.length === 0 ? (
        <Text
          className="text-zinc-700 dark:text-zinc-200"
          style={{ fontSize: bodySize }}
        >
          {t("dishCatalog.recipe.noIngredientMatches")}
        </Text>
      ) : (
        matches.map((ingredient) => (
          <IngredientOption
            key={ingredient.fdcId}
            ingredient={ingredient}
            isArabic={isArabic}
            bodySize={bodySize}
            onSelect={onSelect}
          />
        ))
      )}
    </View>
  );
};

export default DishRecipeIngredientPicker;
