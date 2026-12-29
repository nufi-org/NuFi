import { useColorScheme } from "nativewind";
import { useTranslation } from "react-i18next";
import { useProportionalScale } from "@/src/utils/scaling";
import type {
  EditableMealItem,
  EditMealItemModalProps,
} from "./editMealItemDraftModel";
import { useEditMealItemDraftActions } from "./useEditMealItemDraftActions";
import { useEditMealItemDraftState } from "./useEditMealItemDraftState";
import { useEditMealItemDraftView } from "./useEditMealItemDraftView";

export type {
  EditableMealItem,
  EditMealItemModalProps,
} from "./editMealItemDraftModel";
export {
  buildReplacementFoodPayload,
  QUICK_QUANTITIES,
  resolveMealTypeOptions,
  resolveSemanticTagLabelKey,
} from "./editMealItemDraftModel";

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
  const { responsiveSize } = useProportionalScale();
  const form = useEditMealItemDraftState({ item, initialConfirmDelete });
  const actions = useEditMealItemDraftActions({
    visible,
    isPending,
    errorText: t("daySummary.actionError"),
    mode: form.mode,
    debouncedSearch: form.debouncedSearch,
    draftMealTime: form.draftMealTime,
    draftConsumedAt: form.draftConsumedAt,
    isValidQty: form.isValidQty,
    effectiveQty: form.effectiveQty,
    setMode: form.setMode,
    setQtyInput: form.setQtyInput,
    setDraftConsumedAt: form.setDraftConsumedAt,
    setConfirmDelete: form.setConfirmDelete,
    setErrorMessage: form.setErrorMessage,
    onSave,
    onReplace,
    onDelete,
  });
  const view = useEditMealItemDraftView({
    item,
    effectiveQty: form.effectiveQty,
    draftMealTime: form.draftMealTime,
    t,
    language: i18n.language,
    responsiveSize,
  });
  return {
    t,
    language: i18n.language,
    isDark: colorScheme === "dark",
    isRTL: i18n.dir() === "rtl",
    ...view,
    mode: form.mode,
    qtyInput: form.qtyInput,
    isValidQty: form.isValidQty,
    effectiveQty: form.effectiveQty,
    draftMealTime: form.draftMealTime,
    setDraftMealTime: form.setDraftMealTime,
    draftConsumedAt: form.draftConsumedAt,
    searchTerm: form.searchTerm,
    setSearchTerm: form.setSearchTerm,
    confirmDelete: form.confirmDelete,
    setConfirmDelete: form.setConfirmDelete,
    errorMessage: form.errorMessage,
    ...actions,
  };
}

export type EditMealItemDraftController = ReturnType<
  typeof useEditMealItemDraft
>;
