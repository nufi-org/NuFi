import type {
  CustomRecipe,
  LiveRecipeEvaluation,
  RecipeType,
} from "@/src/utils/customRecipes";
import type { BuilderComponent } from "./types";
import { BuilderHeader } from "./BuilderHeader";
import { ComponentsSection } from "./ComponentsSection";
import { MealTimeSection } from "./MealTimeSection";
import { RecipeDetailsSection } from "./RecipeDetailsSection";
import { TotalsSection } from "./TotalsSection";

export function BuilderScreenSections({
  recipeType,
  isRTL,
  isAr,
  notice,
  errorMessage,
  name,
  onNameChange,
  servingsText,
  onServingsChange,
  volumeText,
  onVolumeChange,
  components,
  evaluation,
  savedRecipe,
  evaluating,
  validationErrorKey,
  mealTime,
  mealTimeOptions,
  onSelectMealTime,
  glyphSize,
  onAdd,
  onSwap,
  onRemove,
  onUpdate,
}: {
  recipeType: RecipeType;
  isRTL: boolean;
  isAr: boolean;
  notice: string | null;
  errorMessage: string | null;
  name: string;
  onNameChange: (value: string) => void;
  servingsText: string;
  onServingsChange: (value: string) => void;
  volumeText: string;
  onVolumeChange: (value: string) => void;
  components: BuilderComponent[];
  evaluation: LiveRecipeEvaluation | null;
  savedRecipe?: CustomRecipe;
  evaluating: boolean;
  validationErrorKey: string | null;
  mealTime: string;
  mealTimeOptions: string[];
  onSelectMealTime: (value: string) => void;
  glyphSize: number;
  onAdd: () => void;
  onSwap: (key: string) => void;
  onRemove: (key: string) => void;
  onUpdate: (key: string, patch: Partial<BuilderComponent>) => void;
}) {
  return (
    <>
      <BuilderHeader
        recipeType={recipeType}
        isRTL={isRTL}
        notice={notice}
        errorMessage={errorMessage}
      />
      <RecipeDetailsSection
        recipeType={recipeType}
        isRTL={isRTL}
        name={name}
        onNameChange={onNameChange}
        servingsText={servingsText}
        onServingsChange={onServingsChange}
        volumeText={volumeText}
        onVolumeChange={onVolumeChange}
      />
      <ComponentsSection
        components={components}
        evaluation={evaluation}
        savedRecipe={savedRecipe}
        isRTL={isRTL}
        isAr={isAr}
        glyphSize={glyphSize}
        onAdd={onAdd}
        onSwap={onSwap}
        onRemove={onRemove}
        onUpdate={onUpdate}
      />
      <TotalsSection
        evaluation={evaluation}
        evaluating={evaluating}
        recipeType={recipeType}
        validationErrorKey={validationErrorKey}
      />
      <MealTimeSection
        options={mealTimeOptions}
        mealTime={mealTime}
        onSelect={onSelectMealTime}
      />
    </>
  );
}
