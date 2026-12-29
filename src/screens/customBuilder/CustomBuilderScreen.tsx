import React, { useMemo } from "react";
import { useLocalSearchParams } from "expo-router";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import ScreenView from "@/src/components/ScreenView";
import CatalogPickerModal from "@/src/components/CatalogPickerModal";
import useInsertMeal from "@/src/query/hooks/useInsertMeal";
import { useProportionalScale } from "@/src/utils/scaling";
import {
  getCustomRecipeById,
  type RecipeType,
} from "@/src/utils/customRecipes";
import { BuilderActions } from "./builder/BuilderActions";
import { BuilderScreenSections } from "./builder/BuilderScreenSections";
import { useBuilderEditor } from "./builder/useBuilderEditor";
import { useCatalogPicker } from "./builder/useCatalogPicker";
import { useBuilderActions } from "./builder/useBuilderActions";

const resolveRecipeType = (type: string | undefined): RecipeType =>
  type === "drink" ? "drink" : "food";

export default function CustomBuilderScreen() {
  const params = useLocalSearchParams<{
    type?: string;
    recipeId?: string;
  }>();
  const recipeType = resolveRecipeType(params.type);
  const initialRecipe = useMemo(
    () =>
      typeof params.recipeId === "string" && params.recipeId
        ? getCustomRecipeById(params.recipeId)
        : undefined,
    [params.recipeId],
  );
  const { t, i18n } = useTranslation();
  const { responsiveSize } = useProportionalScale();
  const language = i18n.resolvedLanguage ?? i18n.language ?? "ar";
  const isRTL = i18n.dir(language) === "rtl";
  const isAr = language.startsWith("ar");
  const { insertMealAsync, isPending } = useInsertMeal();
  const editor = useBuilderEditor(initialRecipe, recipeType);
  const { form, evaluation, evaluating, validationErrorKey } = editor;
  const { handleSave, handleSync, handleLogNow, handleDelete } =
    useBuilderActions({ editor, insertMealAsync, t });
  const picker = useCatalogPicker({
    components: form.components,
    setComponents: form.setComponents,
    touch: form.touch,
  });
  const mealTimeOptions = useMemo(
    () =>
      recipeType === "drink"
        ? ["drink", "snack"]
        : ["breakfast", "lunch", "dinner", "snack"],
    [recipeType],
  );
  const busyAny = form.busy || isPending;
  const hasDrift = Boolean(evaluation?.hasDrift && form.savedRecipe);
  const hasSavedRecipe = Boolean(form.savedRecipe);

  return (
    <ScreenView scrollable padding>
      <View
        testID="custom-builder-screen"
        style={{ direction: isRTL ? "rtl" : "ltr" }}
        className="gap-4 pb-12"
      >
        <BuilderScreenSections
          recipeType={recipeType}
          isRTL={isRTL}
          isAr={isAr}
          notice={form.notice}
          errorMessage={form.errorMessage}
          name={form.name}
          onNameChange={editor.handleNameChange}
          servingsText={form.servingsText}
          onServingsChange={editor.handleServingsChange}
          volumeText={form.volumeText}
          onVolumeChange={editor.handleVolumeChange}
          components={form.components}
          evaluation={evaluation}
          savedRecipe={form.savedRecipe}
          evaluating={evaluating}
          validationErrorKey={validationErrorKey}
          mealTime={form.mealTime}
          mealTimeOptions={mealTimeOptions}
          onSelectMealTime={form.setMealTime}
          glyphSize={responsiveSize(15)}
          onAdd={picker.openAddPicker}
          onSwap={picker.openSwapPicker}
          onRemove={form.removeComponent}
          onUpdate={form.updateComponent}
        />
        <BuilderActions
          busyAny={busyAny}
          isPending={isPending}
          hasDrift={hasDrift}
          hasSavedRecipe={hasSavedRecipe}
          validationErrorKey={validationErrorKey}
          onSave={() => {
            void handleSave();
          }}
          onLogNow={() => {
            void handleLogNow();
          }}
          onSync={() => {
            void handleSync();
          }}
          onDelete={handleDelete}
        />
      </View>
      <CatalogPickerModal
        visible={picker.pickerOpen}
        mode={recipeType}
        title={t(
          picker.pickerMode === "swap"
            ? "favorites.builder.components.swapTitle"
            : "favorites.builder.components.addTitle",
        )}
        onSelect={picker.handlePickerSelect}
        onClose={picker.closePicker}
        testID="builder-catalog-picker"
      />
    </ScreenView>
  );
}
