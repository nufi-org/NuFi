import { useTranslation } from "react-i18next";
import {
  GENERIC_SUPPLEMENTS_CATALOG,
  findGenericSupplementByNutrientId,
} from "@/src/data/genericSupplements";
import type { SupplementEntrySectionProps } from "./supplementEntryModel";
import {
  useSupplementCatalogSelection,
  useSupplementDoseFields,
} from "./useSupplementSelectionState";
import { useSupplementQueueState } from "./useSupplementQueueState";
import {
  resolveSupplementUnitOptions,
  useSupplementEntryHandlers,
} from "./useSupplementEntryHandlers";

export const useSupplementEntryState = (
  props: SupplementEntrySectionProps,
) => {
  const { dateValid, isSaving, onInvalidDate, onSave } = props;
  const { t, i18n } = useTranslation();
  const defaultCatalog =
    findGenericSupplementByNutrientId("vitamin_d") ??
    GENERIC_SUPPLEMENTS_CATALOG[0];
  const selection = useSupplementCatalogSelection({
    defaultCatalog,
    translate: t,
  });
  const dose = useSupplementDoseFields({
    defaultCatalog,
    selectedCatalog: selection.selectedCatalog,
    activeForm: selection.activeForm,
  });
  const queue = useSupplementQueueState({
    dateValid,
    isSaving,
    onInvalidDate,
    onSave,
    t,
    i18n,
    entryMode: selection.entryMode,
    selectedCatalog: selection.selectedCatalog,
    activeForm: selection.activeForm,
    selectedUnit: dose.selectedUnit,
    dosePreview: dose.dosePreview,
    setExplicitElementalText: dose.setExplicitElementalText,
    isCompoundWeight: dose.isCompoundWeight,
    parsedExplicitElemental: dose.parsedExplicitElemental,
    folateTakenWithFood: dose.folateTakenWithFood,
    vitaminEVariant: dose.vitaminEVariant,
    vitaminAVariant: dose.vitaminAVariant,
    parsedDose: dose.parsedDose,
  });
  const handlers = useSupplementEntryHandlers({
    selection,
    dose,
    setValidationError: queue.setValidationError,
  });
  const unitOptions = resolveSupplementUnitOptions({
    entryMode: selection.entryMode,
    supportedUnits: selection.selectedCatalog.supportedUnits,
  });
  const ulScopeLabel = t(
    `supplements.ui.ulScopes.${selection.selectedCatalog.supplementUl.scope}`,
  );
  return {
    t,
    ...selection,
    ...dose,
    ...queue,
    unitOptions,
    ulScopeLabel,
    ...handlers,
  };
};

export type SupplementEntryViewState = ReturnType<typeof useSupplementEntryState>;
