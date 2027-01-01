import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useModeTokens } from "@/src/modes/useModeTokens";
import { useProportionalScale } from "@/src/utils/scaling";
import type {
  DishRecipeComponent,
  DishRecipeNutrientTotal,
} from "@/src/utils/dishCatalog/recipeNutrition";
import { getDishRecipeIngredientId } from "@/src/utils/dishCatalog/recipeNutrition";

interface DishRecipeNutrientRowProps {
  nutrient: DishRecipeNutrientTotal;
  components: readonly DishRecipeComponent[];
  isArabic: boolean;
  locale: string;
  bodySize: number;
  label?: string;
}

const formatNumber = (value: number, locale: string) =>
  new Intl.NumberFormat(locale, { maximumFractionDigits: 6 }).format(value);

const DishRecipeNutrientRow = ({
  nutrient,
  components,
  isArabic,
  locale,
  bodySize,
  label,
}: DishRecipeNutrientRowProps) => {
  const { t } = useTranslation();
  const tokens = useModeTokens();
  const { responsiveSize } = useProportionalScale();
  const [showContributions, setShowContributions] = useState(false);
  const componentNames = new Map(
    components.map((component) => [
      getDishRecipeIngredientId(component),
      isArabic ? component.nameAr : component.nameEn,
    ]),
  );
  const nutrientName =
    label ??
    (isArabic ? nutrient.nameAr : nutrient.nameEn) ??
    t("dishCatalog.recipe.unknownNutrient", { id: nutrient.id });
  const unit = (isArabic ? nutrient.unitAr : nutrient.unitEn) ?? "";
  const notAvailable = t("dishCatalog.recipe.valueUnavailable");
  const contributions = nutrient.ingredient_contributions
    .filter(
      (
        item,
      ): item is typeof item & { amount: number; share_pct: number } =>
        item.amount !== null && item.share_pct !== null,
    )
    .sort((left, right) => (right.share_pct ?? 0) - (left.share_pct ?? 0))
    .slice(0, 5);
  const nutrientValue =
    nutrient.totals === null
      ? notAvailable
      : t("dishCatalog.recipe.nutrientValues", {
          amount: formatNumber(nutrient.totals, locale),
          unit,
        });

  return (
    <View
      className="border-b border-zinc-200 dark:border-zinc-800"
      style={{ gap: tokens.spacing.xs, paddingVertical: tokens.spacing.sm }}
    >
      <Pressable
        accessibilityLabel={t("dishCatalog.recipe.inspectContributions", {
          nutrient: nutrientName,
        })}
        accessibilityRole="button"
        accessibilityState={{ expanded: showContributions }}
        onPress={() => setShowContributions((current) => !current)}
        style={{
          alignItems: "flex-start",
          gap: tokens.spacing.xs,
          justifyContent: "center",
          minHeight: Math.max(
            tokens.targetSize,
            responsiveSize(44, { min: 44, max: 56 }),
          ),
        }}
      >
        <Text
          className="font-semibold text-zinc-900 dark:text-zinc-100"
          style={{ fontSize: bodySize }}
        >
          {nutrientName}
        </Text>
        <Text
          className="text-zinc-700 dark:text-zinc-200"
          style={{ fontSize: bodySize }}
        >
          {nutrientValue}
        </Text>
      </Pressable>
      {nutrient.per_serving !== null ? (
        <Text
          className="text-zinc-600 dark:text-zinc-300"
          style={{ fontSize: bodySize * 0.9 }}
        >
          {t("dishCatalog.recipe.nutrientPerServing", {
            amount: formatNumber(nutrient.per_serving, locale),
            unit,
          })}
        </Text>
      ) : null}
      {nutrient.per_100g_cooked !== null ? (
        <Text
          className="text-zinc-600 dark:text-zinc-300"
          style={{ fontSize: bodySize * 0.9 }}
        >
          {t("dishCatalog.recipe.nutrientPer100gCooked", {
            amount: formatNumber(nutrient.per_100g_cooked, locale),
            unit,
          })}
        </Text>
      ) : null}
      <Text
        className="text-zinc-600 dark:text-zinc-300"
        style={{ fontSize: bodySize * 0.9 }}
      >
        {t("dishCatalog.recipe.nutrientDeltas", {
          baseline:
            nutrient.delta_from_baseline === null
              ? notAvailable
              : formatNumber(nutrient.delta_from_baseline, locale),
          previous:
            nutrient.delta_from_previous === null
              ? notAvailable
              : formatNumber(nutrient.delta_from_previous, locale),
        })}
      </Text>
      {showContributions ? (
        <View
          accessibilityLabel={t(
            "dishCatalog.recipe.contributionBreakdown",
            { nutrient: nutrientName },
          )}
          style={{
            backgroundColor: tokens.isDark ? "#18181b" : "#f4f4f5",
            borderRadius: responsiveSize(8, { min: 6, max: 12 }),
            gap: tokens.spacing.xs,
            padding: tokens.spacing.sm,
          }}
        >
          {contributions.length === 0 ? (
            <Text
              className="text-zinc-600 dark:text-zinc-300"
              style={{ fontSize: bodySize * 0.9 }}
            >
              {t("dishCatalog.recipe.noMeasuredContributions")}
            </Text>
          ) : (
            contributions.map((contribution) => {
              const name =
                componentNames.get(contribution.ingredientId) ??
                (isArabic ? contribution.nameAr : contribution.nameEn) ??
                t("dishCatalog.recipe.unknownIngredient");
              return (
                <Text
                  key={contribution.ingredientId}
                  className="text-zinc-700 dark:text-zinc-200"
                  style={{ fontSize: bodySize * 0.9 }}
                >
                  {t("dishCatalog.recipe.ingredientContribution", {
                    name,
                    amount: formatNumber(contribution.amount!, locale),
                    unit,
                    share: formatNumber(contribution.share_pct!, locale),
                  })}
                </Text>
              );
            })
          )}
        </View>
      ) : null}
    </View>
  );
};

export default DishRecipeNutrientRow;
