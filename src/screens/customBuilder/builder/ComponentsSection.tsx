import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";
import type {
  CustomRecipe,
  LiveRecipeEvaluation,
  RecipeUnit,
} from "@/src/utils/customRecipes";
import { resolveComponentDisplayName } from "./form";
import { BuilderComponentCard } from "./BuilderComponentCard";
import type { BuilderComponent } from "./types";

export function ComponentsSection({
  components,
  evaluation,
  savedRecipe,
  isRTL,
  isAr,
  glyphSize,
  onAdd,
  onSwap,
  onRemove,
  onUpdate,
}: {
  components: BuilderComponent[];
  evaluation: LiveRecipeEvaluation | null;
  savedRecipe?: CustomRecipe;
  isRTL: boolean;
  isAr: boolean;
  glyphSize: number;
  onAdd: () => void;
  onSwap: (key: string) => void;
  onRemove: (key: string) => void;
  onUpdate: (key: string, patch: Partial<BuilderComponent>) => void;
}) {
  const { t } = useTranslation();
  return (
    <View className="gap-2 rounded-2xl border border-zinc-200 p-3 dark:border-zinc-800">
      <View className="flex-row items-center justify-between gap-2">
        <Text className="flex-1 text-sm font-bold text-zinc-900 dark:text-white">
          {t("favorites.builder.components.title")}
        </Text>
        <Pressable
          testID="builder-add-component"
          accessibilityRole="button"
          accessibilityLabel={t("favorites.builder.components.add")}
          onPress={onAdd}
          className="min-h-11 flex-row items-center justify-center gap-1 rounded-lg bg-emerald-600 px-3 py-2"
        >
          <Ionicons name="add" size={glyphSize} color="#FFFFFF" />
          <Text className="text-xs font-bold text-white">
            {t("favorites.builder.components.add")}
          </Text>
        </Pressable>
      </View>
      {components.length === 0 ? (
        <Text className="rounded-xl border border-dashed border-zinc-300 p-4 text-center text-xs text-zinc-500 dark:border-zinc-700 dark:text-zinc-400">
          {t("favorites.builder.components.empty")}
        </Text>
      ) : (
        (() => {
          const sameUnit =
            components.length > 0 &&
            components.every((component) => component.unit === components[0].unit);
          const totalQuantity = sameUnit
            ? components.reduce((sum, component) => {
                const quantity = Number(component.quantity.replace(",", "."));
                return sum + (Number.isFinite(quantity) && quantity > 0 ? quantity : 0);
              }, 0)
            : 0;
          return (
            <>
              <View
                accessibilityLabel={sameUnit
                  ? t("favorites.builder.components.totalQuantity", {
                      total: totalQuantity,
                      unit: components[0].unit,
                    })
                  : t("favorites.builder.components.guidance")}
                className="gap-1 rounded-xl bg-zinc-100 p-3 dark:bg-zinc-900"
              >
                {sameUnit ? (
                  <Text className="text-sm font-bold text-zinc-900 dark:text-white">
                    {t("favorites.builder.components.totalQuantity", {
                      total: totalQuantity,
                      unit: components[0].unit,
                    })}
                  </Text>
                ) : null}
                <Text className="text-xs leading-5 text-zinc-600 dark:text-zinc-300">
                  {t("favorites.builder.components.guidance")}
                </Text>
              </View>
              {components.map((component, index) => {
          const missingList = evaluation?.missingComponentIds ?? [];
          const changedList = evaluation?.changedComponentIds ?? [];
          const quantity = Number(component.quantity.replace(",", "."));
          const sharePct =
            sameUnit && totalQuantity > 0 && Number.isFinite(quantity)
              ? (Math.max(0, quantity) / totalQuantity) * 100
              : null;
          return (
            <BuilderComponentCard
              key={component.key}
              component={component}
              index={index}
              sharePct={sharePct}
              displayName={resolveComponentDisplayName({
                component,
                index,
                evaluation,
                isAr,
                savedRecipe,
              })}
              isMissing={missingList.includes(component.foodId)}
              isChanged={changedList.includes(component.foodId)}
              isRTL={isRTL}
              glyphSize={glyphSize}
              onSwap={() => onSwap(component.key)}
              onRemove={() => onRemove(component.key)}
              onQuantityChange={(value) =>
                onUpdate(component.key, { quantity: value })
              }
              onUnitChange={(unit: RecipeUnit) =>
                onUpdate(component.key, { unit })
              }
            />
          );
              })}
            </>
          );
        })()
      )}
    </View>
  );
}
