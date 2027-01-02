import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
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

interface ContributionBreakdownProps {
  nutrient: DishRecipeNutrientTotal;
  components: readonly DishRecipeComponent[];
  isArabic: boolean;
  locale: string;
  bodySize: number;
  nutrientName: string;
  unit: string;
}

interface NutrientDetailsProps {
  nutrient: DishRecipeNutrientTotal;
  locale: string;
  bodySize: number;
  unit: string;
}

type MeasuredContribution = DishRecipeNutrientTotal["ingredient_contributions"][number] & {
  amount: number;
  share_pct: number;
};

const formatNumber = (value: number, locale: string) =>
  new Intl.NumberFormat(locale, { maximumFractionDigits: 6 }).format(value);

const getNutrientName = ({
  nutrient,
  label,
  isArabic,
  t,
}: {
  nutrient: DishRecipeNutrientTotal;
  label: string | undefined;
  isArabic: boolean;
  t: TFunction;
}): string => {
  if (label) return label;
  const localized = isArabic ? nutrient.nameAr : nutrient.nameEn;
  if (localized) return localized;
  return t("dishCatalog.recipe.unknownNutrient", { id: nutrient.id });
};

const getNutrientValueText = ({
  nutrient,
  locale,
  unit,
  t,
}: {
  nutrient: DishRecipeNutrientTotal;
  locale: string;
  unit: string;
  t: TFunction;
}): string => {
  if (nutrient.totals === null) {
    return t("dishCatalog.recipe.valueUnavailable");
  }
  return t("dishCatalog.recipe.nutrientValues", {
    amount: formatNumber(nutrient.totals, locale),
    unit,
  });
};

const getTopContributions = (
  nutrient: DishRecipeNutrientTotal,
): MeasuredContribution[] =>
  nutrient.ingredient_contributions
    .filter(
      (item): item is MeasuredContribution =>
        item.amount !== null && item.share_pct !== null,
    )
    .sort((left, right) => right.share_pct - left.share_pct)
    .slice(0, 5);

const NutrientDetails = ({
  nutrient,
  locale,
  bodySize,
  unit,
}: NutrientDetailsProps) => {
  const { t } = useTranslation();
  const notAvailable = t("dishCatalog.recipe.valueUnavailable");
  const detailStyle = {
    fontSize: bodySize * 0.9,
  };
  const formatSignedDelta = (value: number | null) => {
    if (value === null) return notAvailable;
    const formatted = formatNumber(Math.abs(value), locale);
    if (value > 0) return `+${formatted}`;
    if (value < 0) return `−${formatted}`;
    return formatted;
  };
  return (
    <>
      {nutrient.per_serving !== null ? (
        <Text
          className="text-zinc-600 dark:text-zinc-300"
          style={detailStyle}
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
          style={detailStyle}
        >
          {t("dishCatalog.recipe.nutrientPer100gCooked", {
            amount: formatNumber(nutrient.per_100g_cooked, locale),
            unit,
          })}
        </Text>
      ) : null}
      <Text className="text-zinc-600 dark:text-zinc-300" style={detailStyle}>
        {t("dishCatalog.recipe.nutrientDeltas", {
          baseline: formatSignedDelta(nutrient.delta_from_baseline),
          previous: formatSignedDelta(nutrient.delta_from_previous),
        })}
      </Text>
    </>
  );
};

const ContributionLine = ({
  contribution,
  name,
  locale,
  unit,
  bodySize,
}: {
  contribution: MeasuredContribution;
  name: string;
  locale: string;
  unit: string;
  bodySize: number;
}) => {
  const { t } = useTranslation();
  return (
    <Text
      className="text-zinc-700 dark:text-zinc-200"
      style={{ fontSize: bodySize * 0.9 }}
    >
      {t("dishCatalog.recipe.ingredientContribution", {
        name,
        amount: formatNumber(contribution.amount, locale),
        unit,
        share: formatNumber(contribution.share_pct, locale),
      })}
    </Text>
  );
};

const ContributionBreakdown = ({
  nutrient,
  components,
  isArabic,
  locale,
  bodySize,
  nutrientName,
  unit,
}: ContributionBreakdownProps) => {
  const { t } = useTranslation();
  const tokens = useModeTokens();
  const { responsiveSize } = useProportionalScale();
  const componentNames = new Map(
    components.map((component) => [
      getDishRecipeIngredientId(component),
      isArabic ? component.nameAr : component.nameEn,
    ]),
  );
  const contributions = getTopContributions(nutrient);
  return (
    <View
      accessibilityLabel={t("dishCatalog.recipe.contributionBreakdown", {
        nutrient: nutrientName,
      })}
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
          const fallbackName = isArabic
            ? contribution.nameAr
            : contribution.nameEn;
          const name =
            componentNames.get(contribution.ingredientId) ??
            fallbackName ??
            t("dishCatalog.recipe.unknownIngredient");
          return (
            <ContributionLine
              key={contribution.ingredientId}
              contribution={contribution}
              name={name}
              locale={locale}
              unit={unit}
              bodySize={bodySize}
            />
          );
        })
      )}
    </View>
  );
};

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
  const nutrientName = getNutrientName({ nutrient, label, isArabic, t });
  const unit = (isArabic ? nutrient.unitAr : nutrient.unitEn) ?? "";
  const nutrientValue = getNutrientValueText({ nutrient, locale, unit, t });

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
      <NutrientDetails
        nutrient={nutrient}
        locale={locale}
        bodySize={bodySize}
        unit={unit}
      />
      {showContributions ? (
        <ContributionBreakdown
          nutrient={nutrient}
          components={components}
          isArabic={isArabic}
          locale={locale}
          bodySize={bodySize}
          nutrientName={nutrientName}
          unit={unit}
        />
      ) : null}
    </View>
  );
};

export default DishRecipeNutrientRow;
