import { useColorScheme } from "nativewind";
import { useTranslation } from "react-i18next";
import { useEntryTimestamp } from "@/src/context/EntryTimestampContext";
import { useProportionalScale } from "@/src/utils/scaling";
import {
  buildDaySummaryHeaderModel,
  buildDaySummarySections,
  resolveDaySummarySizes,
} from "./daySummarySectionModel";
import { useDaySummaryEditor } from "./useDaySummaryEditor";
import { useDaySummaryLiveState } from "./useDaySummaryLiveState";
import { useDaySummaryQueryState } from "./useDaySummaryQueryState";

export type {
  DaySummaryHeaderModel,
  MealItemViewModel,
  MealSectionViewModel,
  MealType,
  MutationCommandResult,
  SaveEditValidationResult,
} from "./daySummaryTypes";
export {
  buildItemRef,
  parseLocalDateKey,
  validateSaveEditPayload,
} from "./daySummaryItemModel";

export function useDaySummaryController({
  startDate,
  endDate,
}: {
  startDate: string;
  endDate: string;
}) {
  const { t, i18n } = useTranslation();
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const isRTL = i18n.dir() === "rtl";
  const { timeFormat } = useEntryTimestamp();
  const { responsiveSize } = useProportionalScale();

  const query = useDaySummaryQueryState({
    startDate,
    endDate,
    language: i18n.language,
  });
  const live = useDaySummaryLiveState({
    effectiveStartDate: query.effectiveStartDate,
    meals: query.meals,
    waterDailyTotal: query.water?.daily_total,
  });
  const editor = useDaySummaryEditor({
    effectiveStartDate: query.effectiveStartDate,
    effectiveEndDate: query.effectiveEndDate,
  });
  const headerModel = buildDaySummaryHeaderModel({
    t,
    formattedDate: query.formattedDate,
    liveSnapshot: live.liveSnapshot,
    primaryAddMealSlot: live.primaryAddMealSlot,
    openAddMeal: editor.openAddMeal,
  });
  const sizes = resolveDaySummarySizes(responsiveSize);
  const sections = buildDaySummarySections({
    sectionTypes: live.sectionTypes,
    visibleSlots: live.visibleSlots,
    meals: query.meals,
    calculated: live.calculated as Record<string, { energy: number }>,
    budgetBySlot: live.budgetBySlot,
    language: i18n.language,
    timeFormat,
    isDark,
    isRTL,
    ...sizes,
    t,
    onOpenEdit: editor.openItemEditor,
    onAddMeal: editor.openAddMeal,
  });
  return {
    headerModel,
    sections,
    openAiRecommendation: editor.openAiRecommendation,
    modalProps: {
      visible: Boolean(editor.selectedItem),
      item: editor.selectedItem,
      dateLabel: query.formattedDate,
      isPending: editor.isPending,
      initialConfirmDelete: editor.modalConfirmDelete,
      onClose: editor.closeModal,
      onSave: editor.handleSaveEdit,
      onReplace: editor.handleReplaceItem,
      onDelete: editor.handleDeleteItem,
    },
  };
}
