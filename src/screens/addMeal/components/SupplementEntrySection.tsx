import React, { useMemo, useState } from "react";
import { ScrollView } from "react-native";
import {
  SupplementCatalogSection,
  SupplementChemicalFormSection,
  SupplementDoseSection,
  SupplementIntroSection,
  SupplementQueueSection,
} from "./SupplementEntrySections";
import { useColorScheme } from "nativewind";
import { useTranslation } from "react-i18next";
import {
  GENERIC_SUPPLEMENTS_CATALOG,
  findGenericSupplementByNutrientId,
  type GenericSupplementCatalogItem,
  type SupplementUnit,
} from "@/src/data/genericSupplements";
import {
  convertSupplementDoseToCanonical,
  type BuildSupplementFoodInput,
} from "@/src/utils/nutritionSystem/supplementUtils";
import type { FoodToInsert } from "@/src/utils/services";
import { useProportionalScale } from "@/src/utils/scaling";

interface SupplementEntrySectionProps {
  dateValid: boolean;
  isSaving: boolean;
  saveErrorMessage?: string | null;
  onInvalidDate: () => void;
  onSave: (foods: FoodToInsert[]) => void;
}

interface QueuedSupplementItem {
  queueId: string;
  displayName: string;
  summaryLine: string;
  ulExceeded: boolean;
  ulApproaching: boolean;
  foodToInsert: FoodToInsert;
}

interface SupplementLocalizedName {
  display: string;
  en: string;
  ar: string;
}

const getEntryValidationError = (
  parsedDose: number,
  isCustomEntry: boolean,
  customName: string,
  translate: (key: string) => string,
): string | null => {
  if (parsedDose <= 0) return translate("supplements.ui.invalidDoseError");
  if (isCustomEntry && !customName.trim()) {
    return translate("supplements.ui.invalidCustomNameError");
  }
  return null;
};

const buildQueuedSupplementItem = (params: {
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
  vitaminEVariant: "natural" | "synthetic";
  vitaminAVariant: "retinol" | "beta_carotene";
  dosePreview: ReturnType<typeof convertSupplementDoseToCanonical>;
  translate: (key: string) => string;
}): QueuedSupplementItem => {
  const {
    entryId,
    names,
    selectedCatalog,
    catalogId,
    parsedDose,
    selectedUnit,
    customForm,
    activeFormId,
    formLabel,
    isCompoundWeight,
    parsedExplicitElemental,
    folateTakenWithFood,
    vitaminEVariant,
    vitaminAVariant,
    dosePreview,
    translate,
  } = params;
  const supplementInput: BuildSupplementFoodInput = {
    id: entryId,
    catalogId,
    name: names.display,
    nameEn: names.en,
    nameAr: names.ar,
    nutrientId: selectedCatalog.nutrientId,
    amount: parsedDose,
    unit: selectedUnit,
    formId: customForm ? undefined : activeFormId,
    formLabel,
    isCompoundWeight:
      selectedCatalog.supportsElementalCompound && isCompoundWeight,
    explicitElementalAmount: parsedExplicitElemental,
    folateTakenWithFood:
      selectedCatalog.nutrientId === "folate" ? folateTakenWithFood : undefined,
    vitaminEVariant:
      selectedCatalog.nutrientId === "vitamin_e" ? vitaminEVariant : undefined,
    vitaminAVariant:
      selectedCatalog.nutrientId === "vitamin_a" ? vitaminAVariant : undefined,
  };
  const foodToInsert: FoodToInsert = {
    id: entryId,
    name: names.display,
    multiplier: 1,
    energy: 0,
    protein: 0,
    carbohydrate: 0,
    fat: 0,
    source: "supplement",
    supplementInput,
  };
  const unitLabel = translate(`supplements.units.${selectedUnit}`);
  const canonicalUnitLabel = translate(
    `supplements.units.${dosePreview.canonicalUnit}`,
  );
  return {
    queueId: entryId,
    displayName: names.display,
    summaryLine: `${parsedDose} ${unitLabel} · ${formLabel} (${dosePreview.canonicalAmount} ${canonicalUnitLabel})`,
    ulExceeded: dosePreview.ulExceeded,
    ulApproaching: dosePreview.ulApproaching,
    foodToInsert,
  };
};

const useSupplementEntryState = ({
  dateValid,
  isSaving,
  onInvalidDate,
  onSave,
}: SupplementEntrySectionProps) => {
  const { t, i18n } = useTranslation();
  const defaultCatalog =
    findGenericSupplementByNutrientId("vitamin_d") ??
    GENERIC_SUPPLEMENTS_CATALOG[0];

  const [entryMode, setEntryMode] = useState<"catalog" | "custom">("catalog");
  const [searchQuery, setSearchQuery] = useState("");
  const [kindFilter, setKindFilter] = useState<"all" | "vitamin" | "mineral">(
    "all",
  );
  const [selectedNutrientId, setSelectedNutrientId] = useState<string>(
    defaultCatalog.nutrientId,
  );
  const [selectedFormId, setSelectedFormId] = useState<string>(
    defaultCatalog.defaultFormId,
  );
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
  const [vitaminEVariant, setVitaminEVariant] = useState<
    "natural" | "synthetic"
  >("natural");
  const [vitaminAVariant, setVitaminAVariant] = useState<
    "retinol" | "beta_carotene"
  >("retinol");

  const [customName, setCustomName] = useState("");
  const [customFormText, setCustomFormText] = useState("");
  const [validationError, setValidationError] = useState<string | null>(null);
  const [queuedItems, setQueuedItems] = useState<QueuedSupplementItem[]>([]);

  const selectedCatalog = useMemo<GenericSupplementCatalogItem>(() => {
    return (
      findGenericSupplementByNutrientId(selectedNutrientId) ?? defaultCatalog
    );
  }, [defaultCatalog, selectedNutrientId]);

  const activeForm = useMemo(() => {
    return (
      selectedCatalog.forms.find((f) => f.id === selectedFormId) ??
      selectedCatalog.forms.find(
        (f) => f.id === selectedCatalog.defaultFormId,
      ) ??
      selectedCatalog.forms[0]
    );
  }, [selectedCatalog, selectedFormId]);

  const filteredCatalog = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return GENERIC_SUPPLEMENTS_CATALOG.filter((item) => {
      if (kindFilter !== "all" && item.kind !== kindFilter) {
        return false;
      }
      if (!query) return true;
      const localizedName = t(item.nameKey).toLowerCase();
      return (
        localizedName.includes(query) ||
        item.nutrientId.toLowerCase().includes(query)
      );
    });
  }, [kindFilter, searchQuery, t]);

  const handleSelectCatalogItem = (item: GenericSupplementCatalogItem) => {
    setSelectedNutrientId(item.nutrientId);
    setSelectedFormId(item.defaultFormId);
    setSelectedUnit(item.defaultUnit);
    const preferredPreset = item.dosePresets[1] ?? item.dosePresets[0];
    setDoseText(preferredPreset ? String(preferredPreset.amount) : "100");
    if (preferredPreset) {
      setSelectedUnit(preferredPreset.unit);
    }
    setIsCompoundWeight(false);
    setExplicitElementalText("");
    setVitaminAVariant("retinol");
    setVitaminEVariant("natural");
    setFolateTakenWithFood(true);
    setValidationError(null);
  };

  const handleSelectForm = (formId: string) => {
    setSelectedFormId(formId);
    if (formId === "beta_carotene") {
      setVitaminAVariant("beta_carotene");
    } else if (formId === "preformed_retinol") {
      setVitaminAVariant("retinol");
    } else if (formId === "dl_alpha_tocopherol_synthetic") {
      setVitaminEVariant("synthetic");
    } else if (formId === "d_alpha_tocopherol_natural") {
      setVitaminEVariant("natural");
    }
    setValidationError(null);
  };

  const parsedDose = useMemo(() => {
    const normalized = doseText.replace(",", ".").trim();
    const num = Number(normalized);
    return Number.isFinite(num) && num > 0 ? num : 0;
  }, [doseText]);

  const parsedExplicitElemental = useMemo(() => {
    const normalized = explicitElementalText.replace(",", ".").trim();
    if (!normalized) return null;
    const num = Number(normalized);
    return Number.isFinite(num) && num > 0 ? num : null;
  }, [explicitElementalText]);

  const dosePreview = useMemo(() => {
    return convertSupplementDoseToCanonical({
      nutrientId: selectedCatalog.nutrientId,
      amount: parsedDose,
      unit: selectedUnit,
      formId: activeForm?.id,
      isCompoundWeight:
        selectedCatalog.supportsElementalCompound && isCompoundWeight,
      explicitElementalAmount: parsedExplicitElemental,
      folateTakenWithFood,
      vitaminEVariant,
      vitaminAVariant,
    });
  }, [
    activeForm?.id,
    folateTakenWithFood,
    isCompoundWeight,
    parsedDose,
    parsedExplicitElemental,
    selectedCatalog.nutrientId,
    selectedCatalog.supportsElementalCompound,
    selectedUnit,
    vitaminAVariant,
    vitaminEVariant,
  ]);

  const getLocalizedBilingualName = (
    nameKey: string,
    customLabel?: string,
  ): { display: string; en: string; ar: string } => {
    if (customLabel) {
      return {
        display: customLabel,
        en: customLabel,
        ar: customLabel,
      };
    }
    const enT = i18n.getFixedT?.("en") ?? t;
    const arT = i18n.getFixedT?.("ar") ?? t;
    return {
      display: t(nameKey),
      en: enT(nameKey),
      ar: arT(nameKey),
    };
  };

  const handleAddToQueue = () => {
    setValidationError(null);
    const validationError = getEntryValidationError(
      parsedDose,
      entryMode === "custom",
      customName,
      t,
    );
    if (validationError) {
      setValidationError(validationError);
      return;
    }

    const names = getLocalizedBilingualName(
      selectedCatalog.nameKey,
      entryMode === "custom" ? customName.trim() : undefined,
    );

    const customForm = entryMode === "custom" ? customFormText.trim() : "";
    const formLabel = resolveFormLabel(
      customForm,
      activeForm?.labelKey,
      selectedCatalog.nameKey,
      t,
    );

    const entryId = `supp-entry-${selectedCatalog.nutrientId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    const queuedItem = buildQueuedSupplementItem({
      entryId,
      names,
      selectedCatalog,
      catalogId: entryMode === "catalog" ? selectedCatalog.id : undefined,
      parsedDose,
      selectedUnit,
      customForm,
      activeFormId: activeForm?.id,
      formLabel,
      isCompoundWeight,
      parsedExplicitElemental,
      folateTakenWithFood,
      vitaminEVariant,
      vitaminAVariant,
      dosePreview,
      translate: t,
    });
    setQueuedItems((previous) => [...previous, queuedItem]);

    if (entryMode === "custom") {
      setCustomName("");
      setCustomFormText("");
      setExplicitElementalText("");
    }
  };

  const handleRemoveQueued = (queueId: string) => {
    setQueuedItems((prev) => prev.filter((q) => q.queueId !== queueId));
  };

  const handleSaveQueue = () => {
    setValidationError(null);
    if (!dateValid) {
      setValidationError(t("home.addMeal.INVALID_DATE"));
      onInvalidDate();
      return;
    }
    if (queuedItems.length === 0) {
      setValidationError(t("home.addMeal.SELECT_SUPPLEMENT_MESSAGE"));
      return;
    }
    if (isSaving) return;
    onSave(queuedItems.map((q) => q.foodToInsert));
  };

  const unitOptions: SupplementUnit[] =
    entryMode === "custom"
      ? Array.from(
          new Set<SupplementUnit>([...selectedCatalog.supportedUnits, "mg", "mcg"]),
        )
      : selectedCatalog.supportedUnits;

  const ulScopeLabel = t(
    `supplements.ui.ulScopes.${selectedCatalog.supplementUl.scope}`,
  );

  return {
    t,
    entryMode,
    setEntryMode,
    searchQuery,
    setSearchQuery,
    kindFilter,
    setKindFilter,
    selectedCatalog,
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
    customName,
    setCustomName,
    customFormText,
    setCustomFormText,
    validationError,
    setValidationError,
    queuedItems,
    activeForm,
    filteredCatalog,
    parsedDose,
    dosePreview,
    unitOptions,
    ulScopeLabel,
    doseText,
    setDoseText,
    handleSelectCatalogItem,
    handleSelectForm,
    handleAddToQueue,
    handleRemoveQueued,
    handleSaveQueue,
  };
};

const resolveFormLabel = (
  customForm: string,
  activeFormLabelKey: string | undefined,
  catalogNameKey: string,
  translate: (key: string) => string,
): string => {
  if (customForm) return customForm;
  return translate(activeFormLabelKey ?? catalogNameKey);
};

export type SupplementEntryViewState = ReturnType<typeof useSupplementEntryState>;

export const SupplementEntrySection: React.FC<SupplementEntrySectionProps> = ({
  dateValid,
  isSaving,
  saveErrorMessage,
  onInvalidDate,
  onSave,
}) => {
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const { responsiveSize } = useProportionalScale();
  const compactMinH = responsiveSize(40, { min: 36, max: 48 });
  const state = useSupplementEntryState({
    dateValid,
    isSaving,
    onInvalidDate,
    onSave,
  });

  return (
    <ScrollView
      className="flex-1"
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingBottom: 32, gap: 12 }}
    >
      <SupplementIntroSection state={state} isDark={isDark} compactMinH={compactMinH} />
      <SupplementCatalogSection state={state} isDark={isDark} compactMinH={compactMinH} />
      <SupplementChemicalFormSection state={state} isDark={isDark} compactMinH={compactMinH} />
      <SupplementDoseSection state={state} isDark={isDark} compactMinH={compactMinH} />
      <SupplementQueueSection state={state} isDark={isDark} compactMinH={compactMinH} isSaving={isSaving} saveErrorMessage={saveErrorMessage} />
    </ScrollView>
  );
};
