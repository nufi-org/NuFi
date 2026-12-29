import { useMemo, useState } from "react";
import {
  findGenericSupplementByNutrientId,
  type GenericSupplementCatalogItem,
  type GenericSupplementForm,
  type SupplementUnit,
} from "@/src/data/genericSupplements";
import { convertSupplementDoseToCanonical } from "@/src/utils/nutritionSystem/supplementUtils";
import type {
  SupplementCatalogSelection,
  SupplementDoseState,
  SupplementEntryMode,
  SupplementKindFilter,
  TranslateFn,
  VitaminAVariant,
  VitaminEVariant,
} from "./supplementEntryModel";
import {
  filterSupplementCatalog,
  parseNullablePositiveDose,
  parsePositiveDose,
} from "./supplementEntryHelpers";

export const useSupplementCatalogSelection = (options: {
  defaultCatalog: GenericSupplementCatalogItem;
  translate: TranslateFn;
}): SupplementCatalogSelection => {
  const { defaultCatalog, translate } = options;
  const [entryMode, setEntryMode] = useState<SupplementEntryMode>("catalog");
  const [searchQuery, setSearchQuery] = useState("");
  const [kindFilter, setKindFilter] = useState<SupplementKindFilter>("all");
  const [selectedNutrientId, setSelectedNutrientId] = useState<string>(
    defaultCatalog.nutrientId,
  );
  const [selectedFormId, setSelectedFormId] = useState<string>(
    defaultCatalog.defaultFormId,
  );
  const selectedCatalog = useMemo(
    () => findGenericSupplementByNutrientId(selectedNutrientId) ?? defaultCatalog,
    [defaultCatalog, selectedNutrientId],
  );
  const activeForm = useMemo(
    () =>
      selectedCatalog.forms.find((f) => f.id === selectedFormId) ??
      selectedCatalog.forms.find((f) => f.id === selectedCatalog.defaultFormId) ??
      selectedCatalog.forms[0],
    [selectedCatalog, selectedFormId],
  );
  const filteredCatalog = useMemo(
    () =>
      filterSupplementCatalog({
        kindFilter,
        searchQuery,
        translate,
      }),
    [kindFilter, searchQuery, translate],
  );
  return {
    entryMode,
    setEntryMode,
    searchQuery,
    setSearchQuery,
    kindFilter,
    setKindFilter,
    selectedNutrientId,
    setSelectedNutrientId,
    selectedFormId,
    setSelectedFormId,
    selectedCatalog,
    activeForm,
    filteredCatalog,
  };
};

export const useSupplementDoseState = (options: {
  defaultCatalog: GenericSupplementCatalogItem;
}): SupplementDoseState => {
  const { defaultCatalog } = options;
  const [doseText, setDoseText] = useState<string>(
    String(
      defaultCatalog.dosePresets[2]?.amount ??
        defaultCatalog.dosePresets[0]?.amount ??
        1000,
    ),
  );
  const [selectedUnit, setSelectedUnit] = useState<SupplementUnit>(
    defaultCatalog.defaultUnit,
  );
  const [isCompoundWeight, setIsCompoundWeight] = useState(false);
  const [explicitElementalText, setExplicitElementalText] = useState("");
  const [folateTakenWithFood, setFolateTakenWithFood] = useState(true);
  const [vitaminEVariant, setVitaminEVariant] =
    useState<VitaminEVariant>("natural");
  const [vitaminAVariant, setVitaminAVariant] =
    useState<VitaminAVariant>("retinol");
  return {
    doseText,
    setDoseText,
    selectedUnit,
    setSelectedUnit,
    isCompoundWeight,
    setIsCompoundWeight,
    explicitElementalText,
    setExplicitElementalText,
    folateTakenWithFood,
    setFolateTakenWithFood,
    vitaminEVariant,
    setVitaminEVariant,
    vitaminAVariant,
    setVitaminAVariant,
  };
};

const useSupplementDoseDerived = (options: {
  dose: SupplementDoseState;
  selectedCatalog: GenericSupplementCatalogItem;
  activeForm: GenericSupplementForm | undefined;
}) => {
  const { dose, selectedCatalog, activeForm } = options;
  const parsedDose = useMemo(
    () => parsePositiveDose({ text: dose.doseText }),
    [dose.doseText],
  );
  const parsedExplicitElemental = useMemo(
    () => parseNullablePositiveDose({ text: dose.explicitElementalText }),
    [dose.explicitElementalText],
  );
  const dosePreview = useMemo(
    () =>
      convertSupplementDoseToCanonical({
        nutrientId: selectedCatalog.nutrientId,
        amount: parsedDose,
        unit: dose.selectedUnit,
        formId: activeForm?.id,
        isCompoundWeight:
          selectedCatalog.supportsElementalCompound && dose.isCompoundWeight,
        explicitElementalAmount: parsedExplicitElemental,
        folateTakenWithFood: dose.folateTakenWithFood,
        vitaminEVariant: dose.vitaminEVariant,
        vitaminAVariant: dose.vitaminAVariant,
      }),
    [
      activeForm?.id,
      dose.folateTakenWithFood,
      dose.isCompoundWeight,
      dose.selectedUnit,
      dose.vitaminAVariant,
      dose.vitaminEVariant,
      parsedDose,
      parsedExplicitElemental,
      selectedCatalog.nutrientId,
      selectedCatalog.supportsElementalCompound,
    ],
  );
  return { parsedDose, parsedExplicitElemental, dosePreview };
};

export const useSupplementDoseFields = (options: {
  defaultCatalog: GenericSupplementCatalogItem;
  selectedCatalog: GenericSupplementCatalogItem;
  activeForm: GenericSupplementForm | undefined;
}) => {
  const { defaultCatalog, selectedCatalog, activeForm } = options;
  const dose = useSupplementDoseState({ defaultCatalog });
  const derived = useSupplementDoseDerived({
    dose,
    selectedCatalog,
    activeForm,
  });
  return { ...dose, ...derived };
};
