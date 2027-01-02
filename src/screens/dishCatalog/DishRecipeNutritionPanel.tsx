import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useModeTokens } from "@/src/modes/useModeTokens";
import { useProportionalScale } from "@/src/utils/scaling";
import {
  isDishRecipeMacroNutrient,
  type DishRecipeComponent,
  type DishRecipeNutrition,
} from "@/src/utils/dishCatalog/recipeNutrition";
import DishRecipeNutrientRow from "./DishRecipeNutrientRow";

interface DishRecipeNutritionPanelProps {
  nutrition: DishRecipeNutrition | null;
  components: readonly DishRecipeComponent[];
}

const formatNumber = (value: number, locale: string) =>
  new Intl.NumberFormat(locale, { maximumFractionDigits: 6 }).format(value);

const DishRecipeNutritionPanel = ({
  nutrition,
  components,
}: DishRecipeNutritionPanelProps) => {
  const { t, i18n } = useTranslation();
  const tokens = useModeTokens();
  const { responsiveSize } = useProportionalScale();
  const locale = i18n.resolvedLanguage ?? i18n.language;
  const isArabic = locale.startsWith("ar");
  const bodySize = responsiveSize(14, { min: 13, max: 18 }) * tokens.fontScale;
  const titleSize = responsiveSize(18, { min: 16, max: 23 }) * tokens.fontScale;

  if (!nutrition) return null;

  const macros = [
    { id: 1008, key: "calories" },
    { id: 1003, key: "protein" },
    { id: 1005, key: "carbohydrate" },
    { id: 1004, key: "fat" },
  ] as const;
  const macroNutrients = macros.flatMap(({ id, key }) => {
    const nutrient = nutrition.nutrients.find((item) => item.id === id);
    return nutrient && nutrient.totals !== null
      ? [
          {
            nutrient,
            label: t(`dishCatalog.recipe.macros.${key}`),
          },
        ]
      : [];
  });
  const otherNutrients = nutrition.nutrients.filter(
    ({ id, totals }) => !isDishRecipeMacroNutrient(id) && totals !== null,
  );

  return (
    <View style={{ gap: tokens.spacing.sm }}>
      <Text
        className="font-bold text-zinc-900 dark:text-zinc-100"
        style={{ fontSize: titleSize }}
      >
        {t("dishCatalog.recipe.nutritionTitle")}
      </Text>
      <View
        accessibilityLabel={t("dishCatalog.recipe.liveImpactHint")}
        className="rounded-xl border border-sky-200 bg-sky-50 dark:border-sky-900 dark:bg-sky-950/40"
        style={{ gap: tokens.spacing.xs, padding: tokens.spacing.sm }}
      >
        <Text
          className="font-semibold text-sky-950 dark:text-sky-100"
          style={{ fontSize: bodySize, lineHeight: bodySize * 1.5 }}
        >
          {t("dishCatalog.recipe.liveImpactTitle")}
        </Text>
        <Text
          className="text-sky-900 dark:text-sky-100"
          style={{
            fontSize: bodySize * 0.9,
            lineHeight: bodySize * 1.5,
          }}
        >
          {t("dishCatalog.recipe.liveImpactHint")}
        </Text>
      </View>
      <Text
        className="text-zinc-700 dark:text-zinc-200"
        style={{ fontSize: bodySize, lineHeight: bodySize * tokens.lineHeightScale }}
      >
        {t("dishCatalog.recipe.nutritionScope", {
          grams: formatNumber(nutrition.totalInputGrams, locale),
        })}
      </Text>
      {nutrition.totalInputGrams === 0 ? (
        <Text
          className="text-zinc-700 dark:text-zinc-200"
          style={{ fontSize: bodySize }}
        >
          {t("dishCatalog.recipe.noIngredients")}
        </Text>
      ) : null}
      {macroNutrients.map(({ nutrient, label }) => (
        <DishRecipeNutrientRow
          key={nutrient.id}
          nutrient={nutrient}
          components={components}
          isArabic={isArabic}
          locale={locale}
          bodySize={bodySize}
          label={label}
        />
      ))}
      {otherNutrients.map((nutrient) => (
        <DishRecipeNutrientRow
          key={nutrient.id}
          nutrient={nutrient}
          components={components}
          isArabic={isArabic}
          locale={locale}
          bodySize={bodySize}
        />
      ))}
    </View>
  );
};

export default DishRecipeNutritionPanel;
