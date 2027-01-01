import type { ReactNode } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useModeTokens } from "@/src/modes/useModeTokens";
import { useProportionalScale } from "@/src/utils/scaling";
import {
  getDishRecipeComponentPath,
  type DishRecipeComponent,
} from "@/src/utils/dishCatalog/recipeNutrition";

interface DishRecipeComponentChildrenProps {
  components: readonly DishRecipeComponent[];
  parentName: string;
  parentPath: string;
  renderChild: (
    component: DishRecipeComponent,
    path: string,
    index: number,
  ) => ReactNode;
}

const DishRecipeComponentChildren = ({
  components,
  parentName,
  parentPath,
  renderChild,
}: DishRecipeComponentChildrenProps) => {
  const { t } = useTranslation();
  const tokens = useModeTokens();
  const { responsiveSize } = useProportionalScale();
  const bodySize = responsiveSize(14, { min: 13, max: 18 }) * tokens.fontScale;

  return (
    <View
      style={{
        borderColor: tokens.isDark ? "#52525b" : "#d4d4d8",
        borderLeftWidth: 2,
        gap: tokens.spacing.sm,
        marginLeft: tokens.spacing.sm,
        paddingLeft: tokens.spacing.sm,
      }}
    >
      <Text
        className="font-semibold text-zinc-800 dark:text-zinc-100"
        style={{ fontSize: bodySize }}
      >
        {t("dishCatalog.recipe.componentsOf", { name: parentName })}
      </Text>
      {components.map((component, index) =>
        renderChild(
          component,
          getDishRecipeComponentPath(component, parentPath, index),
          index,
        ),
      )}
    </View>
  );
};

export default DishRecipeComponentChildren;
