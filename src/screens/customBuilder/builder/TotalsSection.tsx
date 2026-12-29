import { useTranslation } from "react-i18next";
import { ActivityIndicator, Text, View } from "react-native";
import type {
  LiveRecipeEvaluation,
  RecipeType,
} from "@/src/utils/customRecipes";
import { formatValue } from "./form";

type MacroValues = {
  energy: number;
  protein: number;
  carbohydrate: number;
  fat: number;
};

function MacroLine({
  labelKey,
  macros,
}: {
  labelKey: string;
  macros: MacroValues;
}) {
  const { t } = useTranslation();
  return (
    <View className="gap-1">
      <Text className="text-xs font-semibold text-zinc-600 dark:text-zinc-300">
        {t(labelKey)}
      </Text>
      <Text className="text-sm font-bold text-zinc-900 dark:text-white">
        {t("favorites.builder.totals.macroLine", {
          energy: formatValue(macros.energy),
          protein: formatValue(macros.protein),
          carbs: formatValue(macros.carbohydrate),
          fat: formatValue(macros.fat),
        })}
      </Text>
    </View>
  );
}

function VolumeSummary({
  totalVolumeMl,
  perServingVolumeMl,
}: {
  totalVolumeMl: number;
  perServingVolumeMl: number;
}) {
  const { t } = useTranslation();
  return (
    <View className="flex-row flex-wrap items-center gap-2">
      <Text
        testID="builder-total-volume"
        className="rounded-full bg-white px-2 py-1 text-[11px] font-semibold text-emerald-900 dark:bg-zinc-900 dark:text-emerald-100"
      >
        {t("favorites.builder.totals.totalVolume", {
          volume: formatValue(totalVolumeMl),
        })}
      </Text>
      <Text
        testID="builder-serving-volume"
        className="rounded-full bg-white px-2 py-1 text-[11px] font-semibold text-emerald-900 dark:bg-zinc-900 dark:text-emerald-100"
      >
        {t("favorites.builder.totals.perServingVolume", {
          volume: formatValue(perServingVolumeMl),
        })}
      </Text>
    </View>
  );
}

function TotalsStatus({
  evaluation,
  evaluating,
  totals,
  validationErrorKey,
}: {
  evaluation: LiveRecipeEvaluation | null;
  evaluating: boolean;
  totals: LiveRecipeEvaluation | null;
  validationErrorKey: string | null;
}) {
  const { t } = useTranslation();
  return (
    <>
      {evaluating && !totals ? (
        <View className="flex-row items-center gap-2">
          <ActivityIndicator color="#059669" />
          <Text className="text-xs text-zinc-600 dark:text-zinc-300">
            {t("favorites.builder.totals.calculating")}
          </Text>
        </View>
      ) : null}
      {validationErrorKey ? (
        <Text
          testID="builder-validation-error"
          className="text-xs font-semibold text-amber-800 dark:text-amber-200"
        >
          {t(validationErrorKey)}
        </Text>
      ) : null}
      {evaluation?.hasDrift ? (
        <Text
          testID="builder-drift-badge"
          className="self-start rounded-full bg-amber-100 px-2 py-1 text-[11px] font-bold text-amber-900 dark:bg-amber-950/60 dark:text-amber-200"
        >
          {t("favorites.builder.badges.drift")}
        </Text>
      ) : null}
      {evaluation?.hasMissing ? (
        <Text
          testID="builder-missing-badge"
          className="self-start rounded-full bg-red-100 px-2 py-1 text-[11px] font-bold text-red-800 dark:bg-red-950/60 dark:text-red-200"
        >
          {t("favorites.builder.badges.missingSummary")}
        </Text>
      ) : null}
    </>
  );
}

function DrinkVolumeTotals({
  recipeType,
  totals,
}: {
  recipeType: RecipeType;
  totals: LiveRecipeEvaluation;
}) {
  if (recipeType !== "drink") return null;
  if (!totals.per100ml) return null;
  return (
    <>
      <MacroLine
        labelKey="favorites.builder.totals.per100ml"
        macros={totals.per100ml}
      />
      <VolumeSummary
        totalVolumeMl={totals.totalVolumeMl}
        perServingVolumeMl={totals.perServingVolumeMl}
      />
    </>
  );
}

function TotalsValues({
  totals,
  recipeType,
}: {
  totals: LiveRecipeEvaluation;
  recipeType: RecipeType;
}) {
  return (
    <>
      <MacroLine labelKey="favorites.builder.totals.total" macros={totals.totals!} />
      <MacroLine
        labelKey="favorites.builder.totals.perServing"
        macros={totals.perServing!}
      />
      <DrinkVolumeTotals recipeType={recipeType} totals={totals} />
    </>
  );
}

export function TotalsSection({
  evaluation,
  evaluating,
  recipeType,
  validationErrorKey,
}: {
  evaluation: LiveRecipeEvaluation | null;
  evaluating: boolean;
  recipeType: RecipeType;
  validationErrorKey: string | null;
}) {
  const { t } = useTranslation();
  const totals = evaluation?.complete ? evaluation : null;
  return (
    <View
      testID="builder-totals"
      className="gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-3 dark:border-emerald-900 dark:bg-emerald-950/30"
    >
      <Text className="text-sm font-bold text-emerald-900 dark:text-emerald-100">
        {t("favorites.builder.totals.title")}
      </Text>
      <TotalsStatus
        evaluation={evaluation}
        evaluating={evaluating}
        totals={totals}
        validationErrorKey={validationErrorKey}
      />
      {totals ? (
        <TotalsValues totals={totals} recipeType={recipeType} />
      ) : null}
    </View>
  );
}
