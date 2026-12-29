import {
  GENERIC_SUPPLEMENTS_CATALOG,
  type GenericSupplementCatalogItem,
  type SupplementUnit,
} from "@/src/data/genericSupplements";
import {
  convertSupplementDoseToCanonical,
  type BuildSupplementFoodInput,
} from "@/src/utils/nutritionSystem/supplementUtils";
import type { FoodToInsert } from "@/src/utils/services";
import type {
  QueuedSupplementItem,
  SupplementEntryMode,
  SupplementI18n,
  SupplementKindFilter,
  SupplementLocalizedName,
  TranslateFn,
  VitaminAVariant,
  VitaminEVariant,
} from "./supplementEntryModel";

export const getEntryValidationError = (options: {
  parsedDose: number;
  isCustomEntry: boolean;
  customName: string;
  translate: TranslateFn;
}): string | null => {
  const { parsedDose, isCustomEntry, customName, translate } = options;
  if (parsedDose <= 0) return translate("supplements.ui.invalidDoseError");
  if (isCustomEntry && !customName.trim()) {
    return translate("supplements.ui.invalidCustomNameError");
  }
  return null;
};

export const resolveFormLabel = (options: {
  customForm: string;
  activeFormLabelKey: string | undefined;
  catalogNameKey: string;
  translate: TranslateFn;
}): string => {
  const { customForm, activeFormLabelKey, catalogNameKey, translate } = options;
  if (customForm) return customForm;
  return translate(activeFormLabelKey ?? catalogNameKey);
};

export const getLocalizedBilingualName = (options: {
  t: TranslateFn;
  i18n: SupplementI18n;
  nameKey: string;
  customLabel?: string;
}): SupplementLocalizedName => {
  const { t, i18n, nameKey, customLabel } = options;
  if (customLabel) {
    return { display: customLabel, en: customLabel, ar: customLabel };
  }
  const enT = i18n.getFixedT?.("en") ?? t;
  const arT = i18n.getFixedT?.("ar") ?? t;
  return { display: t(nameKey), en: enT(nameKey), ar: arT(nameKey) };
};

export const parsePositiveDose = (options: { text: string }): number => {
  const num = Number(options.text.replace(",", ".").trim());
  return Number.isFinite(num) && num > 0 ? num : 0;
};

export const parseNullablePositiveDose = (options: {
  text: string;
}): number | null => {
  const normalized = options.text.replace(",", ".").trim();
  if (!normalized) return null;
  const parsed = parsePositiveDose({ text: normalized });
  return parsed > 0 ? parsed : null;
};

export const filterSupplementCatalog = (options: {
  kindFilter: SupplementKindFilter;
  searchQuery: string;
  translate: TranslateFn;
}): GenericSupplementCatalogItem[] => {
  const { kindFilter, searchQuery, translate } = options;
  const query = searchQuery.trim().toLowerCase();
  return GENERIC_SUPPLEMENTS_CATALOG.filter((item) => {
    if (kindFilter !== "all" && item.kind !== kindFilter) return false;
    if (!query) return true;
    const localizedName = translate(item.nameKey).toLowerCase();
    return (
      localizedName.includes(query) ||
      item.nutrientId.toLowerCase().includes(query)
    );
  });
};

export interface QueuedSupplementParams {
  entryId: string;
  names: SupplementLocalizedName;
  selectedCatalog: GenericSupplementCatalogItem;
  catalogId: string | undefined;
  parsedDose: number;
  selectedUnit: SupplementUnit;
  customForm: string;
  activeFormId: string | undefined;
  formLabel: string;
  isCompoundWeight: boolean;
  parsedExplicitElemental: number | null;
  folateTakenWithFood: boolean;
  vitaminEVariant: VitaminEVariant;
  vitaminAVariant: VitaminAVariant;
  dosePreview: ReturnType<typeof convertSupplementDoseToCanonical>;
  translate: TranslateFn;
}

const buildSupplementInput = (
  params: QueuedSupplementParams,
): BuildSupplementFoodInput => {
  const { names, selectedCatalog } = params;
  return {
    id: params.entryId,
    catalogId: params.catalogId,
    name: names.display,
    nameEn: names.en,
    nameAr: names.ar,
    nutrientId: selectedCatalog.nutrientId,
    amount: params.parsedDose,
    unit: params.selectedUnit,
    formId: params.customForm ? undefined : params.activeFormId,
    formLabel: params.formLabel,
    isCompoundWeight:
      selectedCatalog.supportsElementalCompound && params.isCompoundWeight,
    explicitElementalAmount: params.parsedExplicitElemental,
    folateTakenWithFood:
      selectedCatalog.nutrientId === "folate"
        ? params.folateTakenWithFood
        : undefined,
    vitaminEVariant:
      selectedCatalog.nutrientId === "vitamin_e"
        ? params.vitaminEVariant
        : undefined,
    vitaminAVariant:
      selectedCatalog.nutrientId === "vitamin_a"
        ? params.vitaminAVariant
        : undefined,
  };
};

const buildSupplementFoodToInsert = (params: {
  entryId: string;
  names: SupplementLocalizedName;
  supplementInput: BuildSupplementFoodInput;
}): FoodToInsert => ({
  id: params.entryId,
  name: params.names.display,
  multiplier: 1,
  energy: 0,
  protein: 0,
  carbohydrate: 0,
  fat: 0,
  source: "supplement",
  supplementInput: params.supplementInput,
});

const formatQueueSummaryLine = (params: QueuedSupplementParams): string => {
  const { translate, selectedUnit, formLabel, dosePreview } = params;
  const unitLabel = translate(`supplements.units.${selectedUnit}`);
  const canonicalUnitLabel = translate(
    `supplements.units.${dosePreview.canonicalUnit}`,
  );
  return `${params.parsedDose} ${unitLabel} · ${formLabel} (${dosePreview.canonicalAmount} ${canonicalUnitLabel})`;
};

export const buildQueuedSupplementItem = (
  params: QueuedSupplementParams,
): QueuedSupplementItem => {
  const supplementInput = buildSupplementInput(params);
  const foodToInsert = buildSupplementFoodToInsert({
    entryId: params.entryId,
    names: params.names,
    supplementInput,
  });
  return {
    queueId: params.entryId,
    displayName: params.names.display,
    summaryLine: formatQueueSummaryLine(params),
    ulExceeded: params.dosePreview.ulExceeded,
    ulApproaching: params.dosePreview.ulApproaching,
    foodToInsert,
  };
};

export const createQueueEntryId = (options: {
  nutrientId: string;
}): string =>
  `supp-entry-${options.nutrientId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

export const resolveEntryModeCustomFlag = (
  entryMode: SupplementEntryMode,
): boolean => entryMode === "custom";
