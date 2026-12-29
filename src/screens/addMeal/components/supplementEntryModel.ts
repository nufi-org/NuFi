import type {
  GenericSupplementCatalogItem,
  GenericSupplementForm,
  SupplementUnit,
} from "@/src/data/genericSupplements";
import type { FoodToInsert } from "@/src/utils/services";

export interface SupplementEntrySectionProps {
  dateValid: boolean;
  isSaving: boolean;
  saveErrorMessage?: string | null;
  onInvalidDate: () => void;
  onSave: (foods: FoodToInsert[]) => void;
}

export interface QueuedSupplementItem {
  queueId: string;
  displayName: string;
  summaryLine: string;
  ulExceeded: boolean;
  ulApproaching: boolean;
  foodToInsert: FoodToInsert;
}

export interface SupplementLocalizedName {
  display: string;
  en: string;
  ar: string;
}

export type TranslateFn = (key: string) => string;

export interface SupplementI18n {
  getFixedT?: (language: string) => TranslateFn;
}

export type SupplementEntryMode = "catalog" | "custom";
export type SupplementKindFilter = "all" | "vitamin" | "mineral";
export type VitaminEVariant = "natural" | "synthetic";
export type VitaminAVariant = "retinol" | "beta_carotene";

export interface SupplementCatalogSelection {
  entryMode: SupplementEntryMode;
  setEntryMode: (mode: SupplementEntryMode) => void;
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  kindFilter: SupplementKindFilter;
  setKindFilter: (filter: SupplementKindFilter) => void;
  selectedNutrientId: string;
  setSelectedNutrientId: (id: string) => void;
  selectedFormId: string;
  setSelectedFormId: (id: string) => void;
  selectedCatalog: GenericSupplementCatalogItem;
  activeForm: GenericSupplementForm | undefined;
  filteredCatalog: GenericSupplementCatalogItem[];
}

export interface SupplementDoseState {
  doseText: string;
  setDoseText: (value: string) => void;
  selectedUnit: SupplementUnit;
  setSelectedUnit: (unit: SupplementUnit) => void;
  isCompoundWeight: boolean;
  setIsCompoundWeight: (value: boolean) => void;
  explicitElementalText: string;
  setExplicitElementalText: (value: string) => void;
  folateTakenWithFood: boolean;
  setFolateTakenWithFood: (value: boolean) => void;
  vitaminEVariant: VitaminEVariant;
  setVitaminEVariant: (value: VitaminEVariant) => void;
  vitaminAVariant: VitaminAVariant;
  setVitaminAVariant: (value: VitaminAVariant) => void;
}
