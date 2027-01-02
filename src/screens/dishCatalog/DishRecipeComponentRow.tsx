import { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useModeTokens } from "@/src/modes/useModeTokens";
import { useProportionalScale } from "@/src/utils/scaling";
import {
  getDishRecipeComponentPath,
  getDishRecipeIngredientId,
  type DishRecipeComponent,
  type PreparationState,
} from "@/src/utils/dishCatalog/recipeNutrition";
import DishRecipeComponentChildren from "./DishRecipeComponentChildren";
import DishRecipeComponentSource from "./DishRecipeComponentSource";
import DishRecipePreparationPicker from "./DishRecipePreparationPicker";

interface DishRecipeComponentRowProps {
  component: DishRecipeComponent;
  isArabic: boolean;
  componentPath?: string;
  onChangeGrams: (ingredientId: string, grams: number) => void;
  onChangePreparation: (
    ingredientId: string,
    state: PreparationState,
  ) => void;
  onRemove: (ingredientId: string) => void;
  onInvalid: () => void;
}

interface GramsStepperProps {
  component: DishRecipeComponent;
  ingredientPath: string;
  name: string;
  gramsText: string;
  onGramsTextChange: (value: string) => void;
  onCommit: () => void;
  onChangeGrams: (ingredientId: string, grams: number) => void;
}

interface RowActionButtonProps {
  label: string;
  text: string;
  onPress: () => void;
  shape: "icon" | "text";
}

interface RowHeaderProps {
  component: DishRecipeComponent;
  name: string;
}

const formatGrams = (grams: number): string =>
  new Intl.NumberFormat("en", { maximumFractionDigits: 3 }).format(grams);

const parseGramsText = (text: string): number | null => {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const grams = Number(trimmed.replace(",", "."));
  if (!Number.isFinite(grams)) return null;
  if (grams < 0) return null;
  return grams;
};

const RowActionButton = ({
  label,
  text,
  onPress,
  shape,
}: RowActionButtonProps) => {
  const tokens = useModeTokens();
  const { responsiveSize } = useProportionalScale();
  const bodySize = responsiveSize(14, { min: 13, max: 18 }) * tokens.fontScale;
  const controlSize = Math.max(
    tokens.targetSize,
    responsiveSize(44, { min: 44, max: 56 }),
  );
  const isIcon = shape === "icon";
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      onPress={onPress}
      style={{
        alignItems: "center",
        borderColor: "#a1a1aa",
        borderRadius: responsiveSize(8, { min: 6, max: 12 }),
        borderWidth: 1,
        height: isIcon ? controlSize : undefined,
        justifyContent: "center",
        minHeight: controlSize,
        paddingHorizontal: isIcon ? undefined : tokens.spacing.md,
        width: isIcon ? controlSize : undefined,
      }}
    >
      <Text
        className="text-zinc-900 dark:text-zinc-100"
        style={{ fontSize: bodySize }}
      >
        {text}
      </Text>
    </Pressable>
  );
};

const GramsStepper = ({
  component,
  ingredientPath,
  name,
  gramsText,
  onGramsTextChange,
  onCommit,
  onChangeGrams,
}: GramsStepperProps) => {
  const { t } = useTranslation();
  const tokens = useModeTokens();
  const { responsiveSize } = useProportionalScale();
  const bodySize = responsiveSize(14, { min: 13, max: 18 }) * tokens.fontScale;
  const controlSize = Math.max(
    tokens.targetSize,
    responsiveSize(44, { min: 44, max: 56 }),
  );
  const ingredientId = getDishRecipeIngredientId(component);
  return (
    <View
      style={{
        alignItems: "center",
        flexDirection: "row",
        flexWrap: "wrap",
        gap: tokens.spacing.sm,
      }}
    >
      <RowActionButton
        shape="icon"
        label={t("dishCatalog.recipe.decreaseWeight", { name })}
        text={t("dishCatalog.recipe.decreaseSymbol")}
        onPress={() =>
          onChangeGrams(
            ingredientPath,
            Math.max(0, component.batchGrams - component.uiBounds.step_grams),
          )
        }
      />
      <TextInput
        key={`${ingredientId}:${component.batchGrams}`}
        accessibilityLabel={t("dishCatalog.recipe.ingredientWeightLabel", {
          name,
        })}
        keyboardType="decimal-pad"
        onChangeText={onGramsTextChange}
        onEndEditing={onCommit}
        selectTextOnFocus
        style={{
          borderColor: "#a1a1aa",
          borderRadius: responsiveSize(8, { min: 6, max: 12 }),
          borderWidth: 1,
          color: tokens.isDark ? "#f4f4f5" : "#18181b",
          fontSize: bodySize,
          minHeight: controlSize,
          paddingHorizontal: tokens.spacing.sm,
          textAlign: "center",
          width: responsiveSize(110, { min: 90, max: 140 }),
        }}
        value={gramsText}
      />
      <Text
        className="text-zinc-700 dark:text-zinc-200"
        style={{ fontSize: bodySize }}
      >
        {t("dishCatalog.recipe.gramsUnit")}
      </Text>
      <RowActionButton
        shape="icon"
        label={t("dishCatalog.recipe.increaseWeight", { name })}
        text={t("dishCatalog.recipe.increaseSymbol")}
        onPress={() =>
          onChangeGrams(
            ingredientPath,
            component.batchGrams + component.uiBounds.step_grams,
          )
        }
      />
      <Text
        className="text-zinc-700 dark:text-zinc-200"
        style={{ fontSize: bodySize }}
      >
        {t("dishCatalog.recipe.ingredientShare", {
          share: formatGrams(component.sharePct),
        })}
      </Text>
      {component.sharePct > 0 ? (
        <View
          accessibilityRole="progressbar"
          accessibilityLabel={t("dishCatalog.recipe.ingredientShare", {
            share: formatGrams(component.sharePct),
          })}
          className="w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-700"
          style={{ height: Math.max(6, bodySize * 0.45), width: "100%" }}
        >
          <View
            className="h-full rounded-full bg-emerald-600 dark:bg-emerald-400"
            style={{ width: `${Math.min(100, Math.max(0, component.sharePct))}%` }}
          />
        </View>
      ) : null}
    </View>
  );
};

const RowHeader = ({ component, name }: RowHeaderProps) => {
  const { t } = useTranslation();
  const tokens = useModeTokens();
  const { responsiveSize } = useProportionalScale();
  const bodySize = responsiveSize(14, { min: 13, max: 18 }) * tokens.fontScale;
  return (
    <>
      <Text
        className="font-semibold text-zinc-900 dark:text-zinc-100"
        style={{ fontSize: bodySize }}
      >
        {name}
      </Text>
      {component.isFryingOilAbsorbed ? (
        <Text
          className="text-amber-800 dark:text-amber-200"
          style={{ fontSize: bodySize * 0.9 }}
        >
          {t("dishCatalog.recipe.absorbedOil")}
        </Text>
      ) : null}
      {component.cookingState ? (
        <Text
          className="text-zinc-600 dark:text-zinc-300"
          style={{ fontSize: bodySize * 0.9 }}
        >
          {t(`dishCatalog.recipe.states.${component.cookingState}`)}
        </Text>
      ) : null}
    </>
  );
};


const DishRecipeComponentRow = ({
  component,
  isArabic,
  componentPath,
  onChangeGrams,
  onChangePreparation,
  onRemove,
  onInvalid,
}: DishRecipeComponentRowProps) => {
  const { t } = useTranslation();
  const tokens = useModeTokens();
  const { responsiveSize } = useProportionalScale();
  const ingredientPath = componentPath ?? getDishRecipeComponentPath(component);
  const name = isArabic ? component.nameAr : component.nameEn;
  const [gramsText, setGramsText] = useState(formatGrams(component.batchGrams));
  const bodySize = responsiveSize(14, { min: 13, max: 18 }) * tokens.fontScale;

  const commitGrams = () => {
    const grams = parseGramsText(gramsText);
    if (grams === null) {
      setGramsText(formatGrams(component.batchGrams));
      onInvalid();
      return;
    }
    onChangeGrams(ingredientPath, grams);
  };

  return (
    <View
      className="border border-zinc-300 dark:border-zinc-700"
      style={{
        borderRadius: responsiveSize(10, { min: 8, max: 14 }),
        gap: tokens.spacing.sm,
        padding: tokens.spacing.md,
      }}
    >
      <RowHeader component={component} name={name} />
      <GramsStepper
        component={component}
        ingredientPath={ingredientPath}
        name={name}
        gramsText={gramsText}
        onGramsTextChange={setGramsText}
        onCommit={commitGrams}
        onChangeGrams={onChangeGrams}
      />
      <DishRecipeComponentSource
        component={component}
        bodySize={bodySize}
        lineHeightScale={tokens.lineHeightScale}
      />
      <DishRecipePreparationPicker
        component={component}
        name={name}
        onChange={(state) => onChangePreparation(ingredientPath, state)}
      />
      <RowActionButton
        shape="text"
        label={t("dishCatalog.recipe.removeIngredient", { name })}
        text={t("dishCatalog.recipe.removeIngredient", { name })}
        onPress={() => onRemove(ingredientPath)}
      />
      {component.subDish?.components.length ? (
        <DishRecipeComponentChildren
          components={component.subDish.components}
          parentName={name}
          parentPath={ingredientPath}
          renderChild={(child, path) => (
            <DishRecipeComponentRow
              key={path}
              component={child}
              componentPath={path}
              isArabic={isArabic}
              onChangeGrams={onChangeGrams}
              onChangePreparation={onChangePreparation}
              onRemove={onRemove}
              onInvalid={onInvalid}
            />
          )}
        />
      ) : null}
    </View>
  );
};

export default DishRecipeComponentRow;
