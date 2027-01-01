import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useModeTokens } from "@/src/modes/useModeTokens";
import { useProportionalScale } from "@/src/utils/scaling";
import type {
  DishRecipeComponent,
  PreparationState,
} from "@/src/utils/dishCatalog/recipeNutrition";

const PREPARATION_STATES: PreparationState[] = [
  "raw",
  "cooked_boiled",
  "cooked_grilled",
  "cooked_steamed",
  "fried",
  "other",
];

interface DishRecipePreparationPickerProps {
  component: DishRecipeComponent;
  name: string;
  onChange: (state: PreparationState) => void;
}

const DishRecipePreparationPicker = ({
  component,
  name,
  onChange,
}: DishRecipePreparationPickerProps) => {
  const { t } = useTranslation();
  const tokens = useModeTokens();
  const { responsiveSize } = useProportionalScale();
  const bodySize = responsiveSize(12, { min: 12, max: 15 }) * tokens.fontScale;
  const hasCompatibleFactors =
    component.retentionFactors !== null &&
    !component.retentionFactors.applied &&
    component.retentionFactors.baselinePreparationState ===
      component.baselinePreparationState;

  return (
    <View style={{ gap: tokens.spacing.xs }}>
      <Text
        className="text-zinc-700 dark:text-zinc-200"
        style={{ fontSize: bodySize }}
      >
        {t("dishCatalog.recipe.preparationStateLabel", { name })}
      </Text>
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          gap: tokens.spacing.xs,
        }}
      >
        {PREPARATION_STATES.map((state) => {
          const selected = component.preparationState === state;
          return (
            <Pressable
              key={state}
              accessibilityLabel={t(
                `dishCatalog.recipe.preparationStates.${state}`,
              )}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              onPress={() => onChange(state)}
              style={{
                alignItems: "center",
                backgroundColor: selected
                  ? tokens.isDark
                    ? "#3f3f46"
                    : "#e4e4e7"
                  : "transparent",
                borderColor: tokens.isDark ? "#71717a" : "#a1a1aa",
                borderRadius: responsiveSize(8, { min: 6, max: 12 }),
                borderWidth: 1,
                justifyContent: "center",
                minHeight: Math.max(
                  tokens.targetSize,
                  responsiveSize(44, { min: 44, max: 56 }),
                ),
                paddingHorizontal: tokens.spacing.sm,
              }}
            >
              <Text
                className="text-zinc-800 dark:text-zinc-100"
                style={{ fontSize: bodySize }}
              >
                {t(`dishCatalog.recipe.preparationStates.${state}`)}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {component.preparationState !== component.baselinePreparationState &&
      !hasCompatibleFactors ? (
        <Text
          className="text-amber-800 dark:text-amber-200"
          style={{
            fontSize: bodySize,
            lineHeight: bodySize * tokens.lineHeightScale,
          }}
        >
          {t("dishCatalog.recipe.preparationStateUnavailable")}
        </Text>
      ) : null}
    </View>
  );
};

export default DishRecipePreparationPicker;
