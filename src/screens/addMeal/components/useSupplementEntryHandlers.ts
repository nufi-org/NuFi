import type {
  GenericSupplementCatalogItem,
  SupplementUnit,
} from "@/src/data/genericSupplements";
import type { SupplementCatalogSelection, SupplementDoseState } from "./supplementEntryModel";

const applyCatalogItemDefaults = (options: {
  item: GenericSupplementCatalogItem;
  selection: SupplementCatalogSelection;
  dose: SupplementDoseState;
  clearValidationError: () => void;
}) => {
  const { item, selection, dose, clearValidationError } = options;
  selection.setSelectedNutrientId(item.nutrientId);
  selection.setSelectedFormId(item.defaultFormId);
  dose.setSelectedUnit(item.defaultUnit);
  const preferredPreset = item.dosePresets[1] ?? item.dosePresets[0];
  dose.setDoseText(preferredPreset ? String(preferredPreset.amount) : "100");
  if (preferredPreset) dose.setSelectedUnit(preferredPreset.unit);
  dose.setIsCompoundWeight(false);
  dose.setExplicitElementalText("");
  dose.setVitaminAVariant("retinol");
  dose.setVitaminEVariant("natural");
  dose.setFolateTakenWithFood(true);
  clearValidationError();
};

export const useSupplementEntryHandlers = (options: {
  selection: SupplementCatalogSelection;
  dose: SupplementDoseState;
  setValidationError: (value: string | null) => void;
}) => {
  const { selection, dose, setValidationError } = options;
  const clearValidationError = () => setValidationError(null);

  const handleSelectCatalogItem = (item: GenericSupplementCatalogItem) => {
    applyCatalogItemDefaults({ item, selection, dose, clearValidationError });
  };

  const handleSelectForm = (formId: string) => {
    selection.setSelectedFormId(formId);
    if (formId === "beta_carotene") dose.setVitaminAVariant("beta_carotene");
    else if (formId === "preformed_retinol") dose.setVitaminAVariant("retinol");
    else if (formId === "dl_alpha_tocopherol_synthetic") {
      dose.setVitaminEVariant("synthetic");
    } else if (formId === "d_alpha_tocopherol_natural") {
      dose.setVitaminEVariant("natural");
    }
    clearValidationError();
  };

  return { handleSelectCatalogItem, handleSelectForm };
};

export const resolveSupplementUnitOptions = (options: {
  entryMode: "catalog" | "custom";
  supportedUnits: SupplementUnit[];
}): SupplementUnit[] => {
  const { entryMode, supportedUnits } = options;
  if (entryMode !== "custom") return supportedUnits;
  return Array.from(
    new Set<SupplementUnit>([...supportedUnits, "mg", "mcg"]),
  );
};
