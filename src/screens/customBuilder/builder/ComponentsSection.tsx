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
          className="flex-row items-center gap-1 rounded-lg bg-emerald-600 px-3 py-2"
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
        components.map((component, index) => {
          const missingList = evaluation?.missingComponentIds ?? [];
          const changedList = evaluation?.changedComponentIds ?? [];
          return (
            <BuilderComponentCard
              key={component.key}
              component={component}
              index={index}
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
        })
      )}
    </View>
  );
}
