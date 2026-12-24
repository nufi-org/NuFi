import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useColorScheme } from "nativewind";
import useDebounce from "@/src/hooks/useDebounce";
import { Datum, useFoodSearch } from "@/src/query/hooks/useFoodSearch";
import { Food, MealTime } from "@/src/screens/home/types";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import { parseValidDate } from "@/src/utils/consumedAt";
import { resolveLocalizedMealFood } from "@/src/utils/localizeMealFood";
import {
  classifySemanticTag,
  resolveConfiguredMainMealSlots,
} from "@/src/utils/nutritionSystem";
import {
  computeScaledMacroAmount,
  formatMultiplierText,
  isValidMultiplier,
  parseMultiplierInput,
  PORTION_QUANTITY_BOUNDS,
  stepMultiplier,
} from "@/src/utils/portionQuantity";
import { useProportionalScale } from "@/src/utils/scaling";
import { FoodToInsert } from "@/src/utils/services";

export type EditableMealItem = Food & {
  mealTime: MealTime;
};

export interface EditMealItemModalProps {
  visible: boolean;
  item: EditableMealItem | null;
  dateLabel: string;
  isPending: boolean;
  initialConfirmDelete?: boolean;
  onClose: () => void;
  onSave: (payload: {
    multiplier: number;
    mealTime: MealTime;
    consumedAt: Date;
  }) => Promise<void>;
  onReplace: (payload: {
    replacementFood: FoodToInsert;
    targetMealTime: MealTime;
  }) => Promise<void>;
  onDelete: () => Promise<void>;
}

export const QUICK_QUANTITIES = [0.5, 1, 1.5, 2] as const;

const MAIN_MEAL_SLOTS: ReadonlySet<MealTime> = new Set([
  MealTime.Breakfast,
  MealTime.Lunch,
  MealTime.Dinner,
  MealTime.Meal4,
  MealTime.Meal5,
  MealTime.Meal6,
]);

const SEMANTIC_TAG_LABEL_KEYS: Record<string, string> = {
  beverage: "daySummary.tagBeverage",
  fruit_snack: "daySummary.tagSnack",
  compound_item: "daySummary.tagCompound",
  supplement: "daySummary.tagSupplement",
};

export function resolveSemanticTagLabelKey(tag: string): string {
  return SEMANTIC_TAG_LABEL_KEYS[tag] ?? "daySummary.tagMain";
}

export function resolveMealTypeOptions(params: {
  orderedMainSlots: MealTime[];
  itemMealTime: MealTime;
  doesExercise: boolean;
  showWorkoutMeals: boolean;
  takesSupplements: boolean;
}): MealTime[] {
  const options: MealTime[] = [...params.orderedMainSlots];
  const pushUnique = (slot: MealTime) => {
    if (!options.includes(slot)) {
      options.push(slot);
    }
  };

  if (!options.includes(params.itemMealTime) && MAIN_MEAL_SLOTS.has(params.itemMealTime)) {
    pushUnique(params.itemMealTime);
  }

  pushUnique(MealTime.Snack);

  if (params.doesExercise && params.showWorkoutMeals) {
    pushUnique(MealTime.PreWorkout);
    pushUnique(MealTime.PostWorkout);
  } else if (
    params.itemMealTime === MealTime.PreWorkout ||
    params.itemMealTime === MealTime.PostWorkout
  ) {
    pushUnique(params.itemMealTime);
  }

  pushUnique(MealTime.Drink);

  if (params.itemMealTime === MealTime.QuickMeal) {
    pushUnique(MealTime.QuickMeal);
  }

  if (params.takesSupplements || params.itemMealTime === MealTime.Supplements) {
    pushUnique(MealTime.Supplements);
  }

  return options;
}

export function buildReplacementFoodPayload(
  food: Datum,
  multiplier: number,
): FoodToInsert {
  return {
    id: food.id,
    multiplier,
    name: food.name,
    name_en: food.name_en,
    name_ar: food.name_ar,
    protein: food.protein,
    carbohydrate: food.carbohydrate,
    fat: food.fat,
    energy: food.energy,
  };
}

export function useEditMealItemDraft(
  props: Omit<EditMealItemModalProps, "item"> & { item: EditableMealItem },
) {
  const {
    visible,
    item,
    isPending,
    initialConfirmDelete = false,
    onSave,
    onReplace,
    onDelete,
  } = props;
  const { t, i18n } = useTranslation();
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const isRTL = i18n.dir() === "rtl";
  const { responsiveSize } = useProportionalScale();
  const profile = useNutritionSystemStore((s) => s.state.profile);

  const orderedMainSlots = useMemo(
    () =>
      resolveConfiguredMainMealSlots(
        profile.mealsPerDay,
        profile.mainMealOrder,
      ),
    [profile.mainMealOrder, profile.mealsPerDay],
  );

  const mealTypeOptions = useMemo(
    () =>
      resolveMealTypeOptions({
        orderedMainSlots,
        itemMealTime: item.mealTime,
        doesExercise: Boolean(profile.doesExercise),
        showWorkoutMeals: Boolean(profile.showWorkoutMeals),
        takesSupplements: Boolean(profile.takesSupplements),
      }),
    [
      item.mealTime,
      orderedMainSlots,
      profile.doesExercise,
      profile.showWorkoutMeals,
      profile.takesSupplements,
    ],
  );

  const initialQty =
    typeof item.multiplier === "number" &&
    Number.isFinite(item.multiplier) &&
    item.multiplier > 0
      ? item.multiplier
      : 1;

  const initialConsumedAt = useMemo(
    () =>
      parseValidDate(item.consumedAt) ??
      parseValidDate(item.loggedAt) ??
      parseValidDate(item.loggedDay) ??
      new Date(),
    [item.consumedAt, item.loggedAt, item.loggedDay],
  );

  const [mode, setMode] = useState<"edit" | "replace">("edit");
  const [qtyInput, setQtyInput] = useState(() =>
    formatMultiplierText(initialQty),
  );
  const [draftMealTime, setDraftMealTime] = useState<MealTime>(item.mealTime);
  const [draftConsumedAt, setDraftConsumedAt] = useState<Date>(
    () => initialConsumedAt,
  );
  const [searchTerm, setSearchTerm] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(
    Boolean(initialConfirmDelete),
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const debouncedSearch = useDebounce(searchTerm, 220);

  const parsedQty = useMemo(() => parseMultiplierInput(qtyInput), [qtyInput]);
  const isValidQty = isValidMultiplier(
    parsedQty,
    PORTION_QUANTITY_BOUNDS.maxEdit,
  );
  const effectiveQty = isValidQty ? Math.round(parsedQty * 100) / 100 : 1;

  const replaceSearch = useFoodSearch({
    searchTerm: debouncedSearch,
    pageSize: 20,
    mealTime: draftMealTime,
    enabled: visible && mode === "replace",
  });

  const localizedItem = useMemo(
    () =>
      resolveLocalizedMealFood(
        { ...item, multiplier: effectiveQty },
        { language: i18n.language, t },
      ),
    [item, effectiveQty, i18n.language, t],
  );

  const handleQtyTextChange = (text: string) => {
    setQtyInput(text);
    setErrorMessage(null);
  };

  const handleSelectPresetQty = (preset: number) => {
    setQtyInput(String(preset));
    setErrorMessage(null);
  };

  const handleStepQty = (delta: number) => {
    const base = isValidQty ? effectiveQty : 1;
    const next = stepMultiplier(base, delta, {
      min: PORTION_QUANTITY_BOUNDS.minFine,
      max: PORTION_QUANTITY_BOUNDS.maxEdit,
      precision: 100,
    });
    setQtyInput(formatMultiplierText(next));
    setErrorMessage(null);
  };

  const handleConsumedAtChange = (nextDate: Date) => {
    setDraftConsumedAt(nextDate);
    setErrorMessage(null);
  };

  const handleOpenReplaceMode = () => {
    setConfirmDelete(false);
    setMode("replace");
  };

  const handleCancelReplaceMode = () => setMode("edit");

  const handleSavePress = async () => {
    if (!isValidQty || isPending) return;
    setErrorMessage(null);
    try {
      await onSave({
        multiplier: effectiveQty,
        mealTime: draftMealTime,
        consumedAt: draftConsumedAt,
      });
    } catch {
      setErrorMessage(t("daySummary.actionError"));
    }
  };

  const handleDeletePress = async () => {
    if (isPending) return;
    setErrorMessage(null);
    try {
      await onDelete();
    } catch {
      setErrorMessage(t("daySummary.actionError"));
    }
  };

  const handleSelectReplacement = async (food: Datum) => {
    if (isPending) return;
    setErrorMessage(null);
    try {
      await onReplace({
        replacementFood: buildReplacementFoodPayload(food, effectiveQty),
        targetMealTime: draftMealTime,
      });
    } catch {
      setErrorMessage(t("daySummary.actionError"));
    }
  };

  const semanticTag = classifySemanticTag(item, { slotId: draftMealTime });

  return {
    t,
    language: i18n.language,
    isDark,
    isRTL,
    cardWidth: Math.min(
      responsiveSize(460, { axis: "width", min: 300, max: 520 }),
      520,
    ),
    closeBtnSize: responsiveSize(36, { min: 34, max: 42 }),
    stepperBtnSize: responsiveSize(42, { min: 38, max: 48 }),
    replaceListMaxHeight: responsiveSize(360, {
      axis: "height",
      min: 240,
      max: 420,
    }),
    orderedMainSlots,
    mealTypeOptions,
    mode,
    qtyInput,
    isValidQty,
    effectiveQty,
    draftMealTime,
    setDraftMealTime,
    draftConsumedAt,
    searchTerm,
    setSearchTerm,
    confirmDelete,
    setConfirmDelete,
    errorMessage,
    localizedItem,
    semanticTagLabelKey: resolveSemanticTagLabelKey(semanticTag),
    scaledProtein: Math.round(
      computeScaledMacroAmount(item.protein, effectiveQty),
    ),
    scaledCarbs: Math.round(
      computeScaledMacroAmount(item.carbohydrate, effectiveQty),
    ),
    scaledFat: Math.round(
      computeScaledMacroAmount(item.total_fat, effectiveQty),
    ),
    replaceSearch,
    handleQtyTextChange,
    handleSelectPresetQty,
    handleStepQty,
    handleConsumedAtChange,
    handleOpenReplaceMode,
    handleCancelReplaceMode,
    handleSavePress,
    handleDeletePress,
    handleSelectReplacement,
  };
}

export type EditMealItemDraftController = ReturnType<typeof useEditMealItemDraft>;
