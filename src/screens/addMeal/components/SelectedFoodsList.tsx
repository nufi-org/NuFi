import React, { useCallback, useMemo, useState } from "react";
import { useColorScheme } from "nativewind";
import { useTranslation } from "react-i18next";
import { useProportionalScale } from "@/src/utils/scaling";
import { useModeTokens } from "@/src/modes/useModeTokens";
import {
  computeSelectedMealTotals,
  type MealTimeMeta,
  type SelectedMealFood,
} from "../selectionUtils";
import {
  SelectedFoodsPillBar,
  type SelectedFoodsTotals,
} from "./SelectedFoodsSections";
import { SelectedFoodsSummaryModal } from "./SelectedFoodsSummaryModal";

interface SelectedFoodsListProps {
  selectedItems: SelectedMealFood[];
  mealMeta: MealTimeMeta;
  mealLabelOverride?: string;
  shortLabelOverride?: string;
  dateLabel: string;
  isSaving?: boolean;
  onIncrementQuantity: (foodId: string) => void;
  onDecrementQuantity: (foodId: string) => void;
  onRemoveFood: (foodId: string) => void;
  onClearAll: () => void;
  onSave: () => void;
}

function buildCountLabel(
  t: ReturnType<typeof useTranslation>["t"],
  count: number,
): string {
  const key =
    count === 1 ? "home.addMeal.ITEM_COUNT_ONE" : "home.addMeal.ITEM_COUNT_OTHER";
  return t(key, { count });
}

const SelectedFoodsListComponent = (props: SelectedFoodsListProps) => {
  const { t, i18n } = useTranslation();
  const { colorScheme } = useColorScheme();
  const { responsiveSize } = useProportionalScale();
  const modeTokens = useModeTokens();
  const [isSummaryOpen, setIsSummaryOpen] = useState(false);

  const totals = useMemo<SelectedFoodsTotals>(
    () => computeSelectedMealTotals(props.selectedItems),
    [props.selectedItems],
  );
  const onClearAll = props.onClearAll;
  const onSave = props.onSave;
  const handleClear = useCallback(() => {
    onClearAll();
    setIsSummaryOpen(false);
  }, [onClearAll]);
  const handleSaveFromModal = useCallback(() => {
    setIsSummaryOpen(false);
    onSave();
  }, [onSave]);
  const handleOpenSummary = useCallback(() => setIsSummaryOpen(true), []);
  const handleCloseSummary = useCallback(() => setIsSummaryOpen(false), []);

  if (props.selectedItems.length === 0) return null;

  const isDark = colorScheme === "dark";
  const isRTL = i18n.dir() === "rtl";
  const mealLabelEmoji =
    props.mealLabelOverride ?? t(props.mealMeta.mealEmojiNameKey);
  const mealShortName =
    props.shortLabelOverride ?? t(props.mealMeta.shortNameKey);
  const calUnit = t("foods.units.cal");
  const gUnit = t("foods.units.g");
  const pillSummaryText = `${buildCountLabel(t, totals.count)} · ${totals.totalCalories} ${calUnit}`;

  return (
    <>
      <SelectedFoodsPillBar
        selectedItems={props.selectedItems}
        mealMeta={props.mealMeta}
        mealLabelEmoji={mealLabelEmoji}
        mealShortName={mealShortName}
        pillSummaryText={pillSummaryText}
        miniThumbSize={responsiveSize(
          28 * modeTokens.surfaces.itemCard.thumbScale,
          { min: 26, max: 38 },
        )}
        quickSaveSize={Math.max(
          responsiveSize(46, { min: 44, max: 54 }),
          modeTokens.surfaces.modal.minTargetSize,
        )}
        isDark={isDark}
        isRTL={isRTL}
        isSaving={props.isSaving ?? false}
        onOpenSummary={handleOpenSummary}
        onSave={onSave}
      />
      <SelectedFoodsSummaryModal
        visible={isSummaryOpen && props.selectedItems.length > 0}
        selectedItems={props.selectedItems}
        totals={totals}
        mealMeta={props.mealMeta}
        mealLabelEmoji={mealLabelEmoji}
        mealShortName={mealShortName}
        dateLabel={props.dateLabel}
        calUnit={calUnit}
        gUnit={gUnit}
        language={i18n.language}
        isDark={isDark}
        isRTL={isRTL}
        isSaving={props.isSaving ?? false}
        onIncrementQuantity={props.onIncrementQuantity}
        onDecrementQuantity={props.onDecrementQuantity}
        onRemoveFood={props.onRemoveFood}
        onClose={handleCloseSummary}
        onClearAll={handleClear}
        onSave={handleSaveFromModal}
      />
    </>
  );
};

export const SelectedFoodsList = React.memo(SelectedFoodsListComponent);
SelectedFoodsList.displayName = "SelectedFoodsList";
