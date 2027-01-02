import { Text } from "react-native";
import { useTranslation } from "react-i18next";
import type { DishRecipeComponent } from "@/src/utils/dishCatalog/recipeNutrition";

interface DishRecipeComponentSourceProps {
  component: DishRecipeComponent;
  bodySize: number;
  lineHeightScale: number;
}

const DishRecipeComponentSource = ({
  component,
  bodySize,
  lineHeightScale,
}: DishRecipeComponentSourceProps) => {
  const { t } = useTranslation();
  const message =
    component.fdcId === null || component.dataset === null
      ? component.subDish
        ? t("dishCatalog.recipe.subDishComposition")
        : t("dishCatalog.recipe.mappingUnavailable")
      : component.mappingConfidence === "close_proxy"
        ? t("dishCatalog.recipe.proxyMapping", {
            reference: component.referenceHint ?? "",
          })
        : t(
            component.mappingConfidence === "exact"
              ? "dishCatalog.recipe.exactMapping"
              : "dishCatalog.recipe.genericMapping",
            {
              dataset: component.dataset,
              fdcId: component.fdcId,
            },
          );

  const sourceEntryKey =
    component.sourceEntryState === "cooked_only"
      ? "dishCatalog.recipe.sourceEntryCooked"
      : component.sourceEntryState === "raw_only"
        ? "dishCatalog.recipe.sourceEntryRaw"
        : component.sourceEntryState === "both"
          ? "dishCatalog.recipe.sourceEntryBoth"
          : "dishCatalog.recipe.sourceEntryUnknown";

  return (
    <>
      <Text
        className="text-zinc-600 dark:text-zinc-300"
        style={{
          fontSize: bodySize * 0.9,
          lineHeight: bodySize * lineHeightScale,
        }}
      >
        {message}
      </Text>
      <Text
        className="text-zinc-600 dark:text-zinc-300"
        style={{
          fontSize: bodySize * 0.9,
          lineHeight: bodySize * lineHeightScale,
        }}
      >
        {t(sourceEntryKey)}
      </Text>
    </>
  );
};

export default DishRecipeComponentSource;
