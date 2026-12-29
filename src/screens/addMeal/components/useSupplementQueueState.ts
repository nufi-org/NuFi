import { useState } from "react";
import type {
  GenericSupplementCatalogItem,
  GenericSupplementForm,
  SupplementUnit,
} from "@/src/data/genericSupplements";
import { convertSupplementDoseToCanonical } from "@/src/utils/nutritionSystem/supplementUtils";
import type { FoodToInsert } from "@/src/utils/services";
import type {
  QueuedSupplementItem,
  SupplementEntryMode,
  SupplementI18n,
  TranslateFn,
  VitaminAVariant,
  VitaminEVariant,
} from "./supplementEntryModel";
import {
  buildQueuedSupplementItem,
  createQueueEntryId,
  getEntryValidationError,
  getLocalizedBilingualName,
  resolveFormLabel,
} from "./supplementEntryHelpers";

export interface SupplementQueueHookParams {
  dateValid: boolean;
  isSaving: boolean;
  onInvalidDate: () => void;
  onSave: (foods: FoodToInsert[]) => void;
  t: TranslateFn;
  i18n: SupplementI18n;
  entryMode: SupplementEntryMode;
  selectedCatalog: GenericSupplementCatalogItem;
  activeForm: GenericSupplementForm | undefined;
  selectedUnit: SupplementUnit;
  dosePreview: ReturnType<typeof convertSupplementDoseToCanonical>;
  setExplicitElementalText: (value: string) => void;
  isCompoundWeight: boolean;
  parsedExplicitElemental: number | null;
  folateTakenWithFood: boolean;
  vitaminEVariant: VitaminEVariant;
  vitaminAVariant: VitaminAVariant;
  parsedDose: number;
}

interface QueueEntryInput {
  params: SupplementQueueHookParams;
  entryId: string;
  customName: string;
  customFormText: string;
}

const buildQueueEntry = (input: QueueEntryInput): QueuedSupplementItem => {
  const { params, entryId, customName, customFormText } = input;
  const isCustom = params.entryMode === "custom";
  const names = getLocalizedBilingualName({
    t: params.t,
    i18n: params.i18n,
    nameKey: params.selectedCatalog.nameKey,
    customLabel: isCustom ? customName.trim() : undefined,
  });
  const customForm = isCustom ? customFormText.trim() : "";
  const formLabel = resolveFormLabel({
    customForm,
    activeFormLabelKey: params.activeForm?.labelKey,
    catalogNameKey: params.selectedCatalog.nameKey,
    translate: params.t,
  });
  return buildQueuedSupplementItem({
    entryId,
    names,
    selectedCatalog: params.selectedCatalog,
    catalogId: isCustom ? undefined : params.selectedCatalog.id,
    parsedDose: params.parsedDose,
    selectedUnit: params.selectedUnit,
    customForm,
    activeFormId: params.activeForm?.id,
    formLabel,
    isCompoundWeight: params.isCompoundWeight,
    parsedExplicitElemental: params.parsedExplicitElemental,
    folateTakenWithFood: params.folateTakenWithFood,
    vitaminEVariant: params.vitaminEVariant,
    vitaminAVariant: params.vitaminAVariant,
    dosePreview: params.dosePreview,
    translate: params.t,
  });
};

export const useSupplementQueueState = (params: SupplementQueueHookParams) => {
  const [customName, setCustomName] = useState("");
  const [customFormText, setCustomFormText] = useState("");
  const [validationError, setValidationError] = useState<string | null>(null);
  const [queuedItems, setQueuedItems] = useState<QueuedSupplementItem[]>([]);

  const handleAddToQueue = () => {
    setValidationError(null);
    const error = getEntryValidationError({
      parsedDose: params.parsedDose,
      isCustomEntry: params.entryMode === "custom",
      customName,
      translate: params.t,
    });
    if (error) {
      setValidationError(error);
      return;
    }
    const entryId = createQueueEntryId({
      nutrientId: params.selectedCatalog.nutrientId,
    });
    const queuedItem = buildQueueEntry({
      params,
      entryId,
      customName,
      customFormText,
    });
    setQueuedItems((previous) => [...previous, queuedItem]);
    if (params.entryMode === "custom") {
      setCustomName("");
      setCustomFormText("");
      params.setExplicitElementalText("");
    }
  };

  const handleRemoveQueued = (queueId: string) => {
    setQueuedItems((prev) => prev.filter((q) => q.queueId !== queueId));
  };

  const handleSaveQueue = () => {
    setValidationError(null);
    if (!params.dateValid) {
      setValidationError(params.t("home.addMeal.INVALID_DATE"));
      params.onInvalidDate();
      return;
    }
    if (queuedItems.length === 0) {
      setValidationError(params.t("home.addMeal.SELECT_SUPPLEMENT_MESSAGE"));
      return;
    }
    if (params.isSaving) return;
    params.onSave(queuedItems.map((q) => q.foodToInsert));
  };

  return {
    customName,
    setCustomName,
    customFormText,
    setCustomFormText,
    validationError,
    setValidationError,
    queuedItems,
    handleAddToQueue,
    handleRemoveQueued,
    handleSaveQueue,
  };
};
