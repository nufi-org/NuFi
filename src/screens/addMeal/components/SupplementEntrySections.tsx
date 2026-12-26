import React from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { SupplementEntryViewState } from "./SupplementEntrySection";

interface SupplementSectionProps {
  state: SupplementEntryViewState;
  isDark: boolean;
  compactMinH?: number;
  isSaving?: boolean;
  saveErrorMessage?: string | null;
}

const SUPPLEMENT_FILTER_LABEL_KEYS = {
  all: "supplements.ui.filterAll",
  vitamin: "supplements.ui.filterVitamins",
  mineral: "supplements.ui.filterMinerals",
} as const;

export const SupplementIntroSection: React.FC<SupplementSectionProps> = ({
  state,
  isDark,
  compactMinH,
}) => {
  const { t, entryMode, setEntryMode, setValidationError } = state;
  return (
    <>
      {/* NIH ODS badge + Macro isolation note */}
      <View className="rounded-xl border border-teal-200 bg-teal-50/70 p-3 dark:border-teal-800 dark:bg-teal-950/40">
        <View className="flex-row items-center gap-2">
          <Ionicons
            name="shield-checkmark-outline"
            size={16}
            color={isDark ? "#2DD4BF" : "#0F766E"}
          />
          <Text className="flex-1 text-xs font-semibold text-teal-800 dark:text-teal-200">
            {t("supplements.ui.nihOdsBadge")}
          </Text>
        </View>
        <Text className="mt-1 text-xs text-teal-700 dark:text-teal-300">
          {t("supplements.ui.isolationNotice")}
        </Text>
      </View>

      {/* Catalog vs Custom mode switcher */}
      <View className="flex-row gap-2">
        <Pressable
          testID="supplements-mode-catalog"
          accessibilityRole="button"
          onPress={() => {
            setEntryMode("catalog");
            setValidationError(null);
          }}
          style={{ minHeight: compactMinH }}
          className={`flex-1 flex-row items-center justify-center rounded-xl border px-3 py-2 ${
            entryMode === "catalog"
              ? "border-teal-600 bg-teal-600 dark:border-teal-500 dark:bg-teal-500"
              : "border-gray-300 bg-gray-50 dark:border-gray-700 dark:bg-gray-900"
          }`}
        >
          <Text
            className={`text-sm font-semibold ${
              entryMode === "catalog"
                ? "text-white dark:text-gray-950"
                : "text-gray-700 dark:text-gray-200"
            }`}
          >
            {t("supplements.ui.modeCatalog")}
          </Text>
        </Pressable>
        <Pressable
          testID="supplements-mode-custom"
          accessibilityRole="button"
          onPress={() => {
            setEntryMode("custom");
            setValidationError(null);
          }}
          style={{ minHeight: compactMinH }}
          className={`flex-1 flex-row items-center justify-center rounded-xl border px-3 py-2 ${
            entryMode === "custom"
              ? "border-teal-600 bg-teal-600 dark:border-teal-500 dark:bg-teal-500"
              : "border-gray-300 bg-gray-50 dark:border-gray-700 dark:bg-gray-900"
          }`}
        >
          <Text
            className={`text-sm font-semibold ${
              entryMode === "custom"
                ? "text-white dark:text-gray-950"
                : "text-gray-700 dark:text-gray-200"
            }`}
          >
            {t("supplements.ui.modeCustom")}
          </Text>
        </Pressable>
      </View>
    </>
  );
};

export const SupplementCatalogSection: React.FC<SupplementSectionProps> = ({
  state,
  isDark,
}) => {
  const { t, entryMode } = state;
  return (
    <View className="gap-2 rounded-xl border border-gray-200 bg-white p-3 dark:border-gray-800 dark:bg-gray-900">
      <Text className="text-sm font-semibold text-gray-900 dark:text-gray-100">
        {entryMode === "catalog"
          ? t("supplements.ui.catalogTitle")
          : t("supplements.ui.customTitle")}
      </Text>
      <SupplementCustomNameField state={state} isDark={isDark} />
      <SupplementSearchAndFilters state={state} isDark={isDark} />
      <SupplementNutrientChoices state={state} isDark={isDark} />
    </View>
  );
};

const SupplementCustomNameField: React.FC<SupplementSectionProps> = ({
  state,
  isDark,
}) => {
  const { t, entryMode, customName, setCustomName, setValidationError } = state;
  return <>
        {entryMode === "custom" && (
          <View className="gap-2">
            <Text className="text-xs font-medium text-gray-600 dark:text-gray-300">
              {t("supplements.ui.customNameLabel")}
            </Text>
            <TextInput
              testID="supplements-custom-name-input"
              value={customName}
              onChangeText={(val) => {
                setCustomName(val);
                setValidationError(null);
              }}
              placeholder={t("supplements.ui.customNamePlaceholder")}
              placeholderTextColor={isDark ? "#6B7280" : "#9CA3AF"}
              className="rounded-lg border border-gray-300 bg-gray-50 px-3 py-2.5 text-sm text-gray-900 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
            />
            <Text className="text-xs font-medium text-gray-600 dark:text-gray-300">
              {t("supplements.ui.customNutrientLabel")}
            </Text>
          </View>
        )}


  </>;
};

const SupplementSearchAndFilters: React.FC<SupplementSectionProps> = ({
  state,
  isDark,
}) => {
  const { t, searchQuery, setSearchQuery, kindFilter, setKindFilter } = state;
  return <>
        <View className="flex-row items-center rounded-lg border border-gray-300 bg-gray-50 px-3 dark:border-gray-700 dark:bg-gray-800">
          <Ionicons
            name="search-outline"
            size={16}
            color={isDark ? "#9CA3AF" : "#6B7280"}
          />
          <TextInput
            testID="supplements-search-input"
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder={t("supplements.ui.searchPlaceholder")}
            placeholderTextColor={isDark ? "#6B7280" : "#9CA3AF"}
            className="flex-1 px-2 py-2 text-sm text-gray-900 dark:text-gray-100"
          />
        </View>

        <View className="flex-row gap-2">
          {(["all", "vitamin", "mineral"] as const).map((filterKey) => {
            const labelKey = SUPPLEMENT_FILTER_LABEL_KEYS[filterKey];
            const active = kindFilter === filterKey;
            return (
              <Pressable
                key={filterKey}
                testID={`supplements-filter-${filterKey}`}
                accessibilityRole="button"
                onPress={() => setKindFilter(filterKey)}
                className={`rounded-lg border px-3 py-1.5 ${
                  active
                    ? "border-teal-600 bg-teal-50 dark:border-teal-400 dark:bg-teal-950/60"
                    : "border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-800"
                }`}
              >
                <Text
                  className={`text-xs font-medium ${
                    active
                      ? "text-teal-800 dark:text-teal-200"
                      : "text-gray-600 dark:text-gray-300"
                  }`}
                >
                  {t(labelKey)}
                </Text>
              </Pressable>
            );
          })}
        </View>


  </>;
};

const SupplementNutrientChoices: React.FC<SupplementSectionProps> = ({
  state,
}) => {
  const { t, filteredCatalog, selectedCatalog, handleSelectCatalogItem } = state;
  return <>
        <View className="flex-row flex-wrap gap-1.5">
          {filteredCatalog.map((item) => {
            const selected = item.nutrientId === selectedCatalog.nutrientId;
            return (
              <Pressable
                key={item.id}
                testID={`supplements-nutrient-${item.nutrientId}`}
                accessibilityRole="button"
                onPress={() => handleSelectCatalogItem(item)}
                className={`rounded-lg border px-2.5 py-1.5 ${
                  selected
                    ? "border-teal-600 bg-teal-600 dark:border-teal-500 dark:bg-teal-500"
                    : "border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-800"
                }`}
              >
                <Text
                  className={`text-xs font-medium ${
                    selected
                      ? "text-white dark:text-gray-950"
                      : "text-gray-800 dark:text-gray-200"
                  }`}
                >
                  {t(item.nameKey)}
                </Text>
              </Pressable>
            );
          })}
        </View>

  </>;
};

export const SupplementChemicalFormSection: React.FC<SupplementSectionProps> = ({
  state,
  isDark,
}) => (
  <View className="gap-2.5 rounded-xl border border-gray-200 bg-white p-3 dark:border-gray-800 dark:bg-gray-900">
    <Text className="text-sm font-semibold text-gray-900 dark:text-gray-100">
      {state.t("supplements.ui.formLabel")}
    </Text>
    <SupplementFormSelector state={state} isDark={isDark} />
    <SupplementContextOptions state={state} isDark={isDark} />
  </View>
);

const SupplementFormSelector: React.FC<SupplementSectionProps> = ({
  state,
  isDark,
}) => {
  const {
    t,
    entryMode,
    customFormText,
    setCustomFormText,
    selectedCatalog,
    activeForm,
    handleSelectForm,
  } = state;
  return (
    <>
        {entryMode === "custom" ? (
          <TextInput
            testID="supplements-custom-form-input"
            value={customFormText}
            onChangeText={setCustomFormText}
            placeholder={t("supplements.ui.customFormPlaceholder")}
            placeholderTextColor={isDark ? "#6B7280" : "#9CA3AF"}
            className="rounded-lg border border-gray-300 bg-gray-50 px-3 py-2 text-sm text-gray-900 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
          />
        ) : (
          <View className="flex-row flex-wrap gap-1.5">
            {selectedCatalog.forms.map((form) => {
              const selected = form.id === activeForm?.id;
              return (
                <Pressable
                  key={form.id}
                  testID={`supplements-form-${form.id}`}
                  accessibilityRole="button"
                  onPress={() => handleSelectForm(form.id)}
                  className={`rounded-lg border px-2.5 py-1.5 ${
                    selected
                      ? "border-indigo-600 bg-indigo-50 dark:border-indigo-400 dark:bg-indigo-950/60"
                      : "border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-800"
                  }`}
                >
                  <Text
                    className={`text-xs font-medium ${
                      selected
                        ? "text-indigo-800 dark:text-indigo-200"
                        : "text-gray-700 dark:text-gray-300"
                    }`}
                  >
                    {t(form.labelKey)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        )}


    </>
  );
};

const SupplementContextOptions: React.FC<SupplementSectionProps> = ({
  state,
  isDark,
}) => (
  <>
    <SupplementAbsorptionNote state={state} isDark={isDark} />
    <SupplementFolateTiming state={state} isDark={isDark} />
    <SupplementVitaminEVariant state={state} isDark={isDark} />
    <SupplementVitaminAVariant state={state} isDark={isDark} />
  </>
);

const SupplementAbsorptionNote: React.FC<SupplementSectionProps> = ({ state }) => {
  const { t, activeForm } = state;
  return <>{activeForm?.absorptionNoteKey && (
          <View className="rounded-lg bg-blue-50/80 px-2.5 py-2 dark:bg-blue-950/40">
            <Text className="text-xs text-blue-800 dark:text-blue-200">
              {t(activeForm.absorptionNoteKey)}
            </Text>
          </View>
        )}</>;
};

const SupplementFolateTiming: React.FC<SupplementSectionProps> = ({ state }) => {
  const { t, selectedCatalog, activeForm, folateTakenWithFood, setFolateTakenWithFood } = state;
  return <>
        {/* Folate Food vs Fasted DFE Timing */}
        {selectedCatalog.nutrientId === "folate" &&
          activeForm?.id === "folic_acid" && (
            <View className="gap-1.5">
              <Text className="text-xs font-medium text-gray-600 dark:text-gray-300">
                {t("supplements.ui.folateContextLabel")}
              </Text>
              <View className="flex-row gap-2">
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setFolateTakenWithFood(true)}
                  className={`flex-1 rounded-lg border px-2.5 py-2 ${
                    folateTakenWithFood
                      ? "border-teal-600 bg-teal-50 dark:border-teal-400 dark:bg-teal-950/50"
                      : "border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-800"
                  }`}
                >
                  <Text
                    className={`text-center text-xs font-medium ${
                      folateTakenWithFood
                        ? "text-teal-800 dark:text-teal-200"
                        : "text-gray-700 dark:text-gray-300"
                    }`}
                  >
                    {t("supplements.ui.folateWithFood")}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setFolateTakenWithFood(false)}
                  className={`flex-1 rounded-lg border px-2.5 py-2 ${
                    !folateTakenWithFood
                      ? "border-teal-600 bg-teal-50 dark:border-teal-400 dark:bg-teal-950/50"
                      : "border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-800"
                  }`}
                >
                  <Text
                    className={`text-center text-xs font-medium ${
                      !folateTakenWithFood
                        ? "text-teal-800 dark:text-teal-200"
                        : "text-gray-700 dark:text-gray-300"
                    }`}
                  >
                    {t("supplements.ui.folateFasted")}
                  </Text>
                </Pressable>
              </View>
            </View>
          )}


  </>;
};

const SupplementVitaminEVariant: React.FC<SupplementSectionProps> = ({ state }) => {
  const { t, selectedCatalog, entryMode, vitaminEVariant, setVitaminEVariant } = state;
  return <>
        {/* Vitamin E Isomer (Natural vs Synthetic) */}
        {selectedCatalog.nutrientId === "vitamin_e" &&
          entryMode === "custom" && (
            <View className="gap-1.5">
              <Text className="text-xs font-medium text-gray-600 dark:text-gray-300">
                {t("supplements.ui.vitEVariantLabel")}
              </Text>
              <View className="flex-row gap-2">
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setVitaminEVariant("natural")}
                  className={`flex-1 rounded-lg border px-2.5 py-2 ${
                    vitaminEVariant === "natural"
                      ? "border-teal-600 bg-teal-50 dark:border-teal-400 dark:bg-teal-950/50"
                      : "border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-800"
                  }`}
                >
                  <Text className="text-center text-xs font-medium text-gray-800 dark:text-gray-200">
                    {t("supplements.ui.vitENatural")}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setVitaminEVariant("synthetic")}
                  className={`flex-1 rounded-lg border px-2.5 py-2 ${
                    vitaminEVariant === "synthetic"
                      ? "border-teal-600 bg-teal-50 dark:border-teal-400 dark:bg-teal-950/50"
                      : "border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-800"
                  }`}
                >
                  <Text className="text-center text-xs font-medium text-gray-800 dark:text-gray-200">
                    {t("supplements.ui.vitESynthetic")}
                  </Text>
                </Pressable>
              </View>
            </View>
          )}


  </>;
};

const SupplementVitaminAVariant: React.FC<SupplementSectionProps> = ({ state }) => {
  const { t, selectedCatalog, entryMode, vitaminAVariant, setVitaminAVariant } = state;
  return <>
        {/* Vitamin A Retinol vs Beta-Carotene in Custom Mode */}
        {selectedCatalog.nutrientId === "vitamin_a" &&
          entryMode === "custom" && (
            <View className="gap-1.5">
              <Text className="text-xs font-medium text-gray-600 dark:text-gray-300">
                {t("supplements.ui.vitAVariantLabel")}
              </Text>
              <View className="flex-row gap-2">
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setVitaminAVariant("retinol")}
                  className={`flex-1 rounded-lg border px-2.5 py-2 ${
                    vitaminAVariant === "retinol"
                      ? "border-teal-600 bg-teal-50 dark:border-teal-400 dark:bg-teal-950/50"
                      : "border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-800"
                  }`}
                >
                  <Text className="text-center text-xs font-medium text-gray-800 dark:text-gray-200">
                    {t("supplements.ui.vitARetinol")}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setVitaminAVariant("beta_carotene")}
                  className={`flex-1 rounded-lg border px-2.5 py-2 ${
                    vitaminAVariant === "beta_carotene"
                      ? "border-teal-600 bg-teal-50 dark:border-teal-400 dark:bg-teal-950/50"
                      : "border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-800"
                  }`}
                >
                  <Text className="text-center text-xs font-medium text-gray-800 dark:text-gray-200">
                    {t("supplements.ui.vitABetaCarotene")}
                  </Text>
                </Pressable>
              </View>
            </View>
          )}


  </>;
};

export const SupplementDoseSection: React.FC<SupplementSectionProps> = ({
  state,
  isDark,
  compactMinH,
}) => (
  <View className="gap-2.5 rounded-xl border border-gray-200 bg-white p-3 dark:border-gray-800 dark:bg-gray-900">
    <SupplementDosePresetSection state={state} isDark={isDark} />
    <SupplementDoseContextSection state={state} isDark={isDark} />
    <SupplementDosePreviewSection
      state={state}
      isDark={isDark}
      compactMinH={compactMinH}
    />
  </View>
);

export const SupplementDosePresetSection: React.FC<SupplementSectionProps> = ({
  state,
  isDark,
}) => {
  const {
    t,
    entryMode,
    selectedCatalog,
    parsedDose,
    selectedUnit,
    setSelectedUnit,
    doseText,
    setDoseText,
    setValidationError,
    unitOptions,
  } = state;
  return (
    <>

        {entryMode === "catalog" && selectedCatalog.dosePresets.length > 0 && (
          <View className="gap-1.5">
            <Text className="text-xs font-medium text-gray-600 dark:text-gray-300">
              {t("supplements.ui.quickPresetsLabel")}
            </Text>
            <View className="flex-row flex-wrap gap-1.5">
              {selectedCatalog.dosePresets.map((preset) => {
                const isActive =
                  parsedDose === preset.amount && selectedUnit === preset.unit;
                return (
                  <Pressable
                    key={`${preset.amount}-${preset.unit}`}
                    testID={`supplements-preset-${preset.amount}-${preset.unit}`}
                    accessibilityRole="button"
                    onPress={() => {
                      setDoseText(String(preset.amount));
                      setSelectedUnit(preset.unit);
                      setValidationError(null);
                    }}
                    className={`rounded-lg border px-3 py-1.5 ${
                      isActive
                        ? "border-teal-600 bg-teal-50 dark:border-teal-400 dark:bg-teal-950/60"
                        : "border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-800"
                    }`}
                  >
                    <Text
                      className={`text-xs font-semibold ${
                        isActive
                          ? "text-teal-800 dark:text-teal-200"
                          : "text-gray-700 dark:text-gray-200"
                      }`}
                    >
                      {preset.amount} {t(`supplements.units.${preset.unit}`)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        )}

        <View className="flex-row gap-2">
          <View className="flex-1 gap-1">
            <Text className="text-xs font-medium text-gray-600 dark:text-gray-300">
              {t("supplements.ui.doseLabel")}
            </Text>
            <TextInput
              testID="supplements-dose-input"
              value={doseText}
              onChangeText={(val) => {
                setDoseText(val);
                setValidationError(null);
              }}
              keyboardType="decimal-pad"
              placeholder="0"
              placeholderTextColor={isDark ? "#6B7280" : "#9CA3AF"}
              className="rounded-lg border border-gray-300 bg-gray-50 px-3 py-2 text-sm font-semibold text-gray-900 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
            />
          </View>
          <View className="gap-1">
            <Text className="text-xs font-medium text-gray-600 dark:text-gray-300">
              {t("supplements.ui.unitLabel")}
            </Text>
            <View className="flex-row gap-1">
              {unitOptions.map((unitOpt) => {
                const selected = selectedUnit === unitOpt;
                return (
                  <Pressable
                    key={unitOpt}
                    testID={`supplements-unit-${unitOpt}`}
                    accessibilityRole="button"
                    onPress={() => setSelectedUnit(unitOpt)}
                    className={`items-center justify-center rounded-lg border px-3 py-2 ${
                      selected
                        ? "border-teal-600 bg-teal-600 dark:border-teal-500 dark:bg-teal-500"
                        : "border-gray-300 bg-gray-50 dark:border-gray-700 dark:bg-gray-800"
                    }`}
                  >
                    <Text
                      className={`text-xs font-semibold ${
                        selected
                          ? "text-white dark:text-gray-950"
                          : "text-gray-700 dark:text-gray-200"
                      }`}
                    >
                      {t(`supplements.units.${unitOpt}`)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>


    </>
  );
};

export const SupplementDoseContextSection: React.FC<SupplementSectionProps> = ({
  state,
  isDark,
}) => (
  <>
    <SupplementCompoundWeightChoice state={state} isDark={isDark} />
    <SupplementExplicitElementalInput state={state} isDark={isDark} />
  </>
);

const SupplementCompoundWeightChoice: React.FC<SupplementSectionProps> = ({
  state,
}) => {
  const { t, selectedCatalog, isCompoundWeight, setIsCompoundWeight } = state;
  return <>
        {/* Elemental vs Compound Salt Toggle (Minerals) */}
        {selectedCatalog.supportsElementalCompound && (
          <View className="gap-2 pt-1">
            <Text className="text-xs font-medium text-gray-600 dark:text-gray-300">
              {t("supplements.ui.elementalModeLabel")}
            </Text>
            <View className="flex-row gap-2">
              <Pressable
                testID="supplements-weight-elemental"
                accessibilityRole="button"
                onPress={() => setIsCompoundWeight(false)}
                className={`flex-1 rounded-lg border px-2.5 py-2 ${
                  !isCompoundWeight
                    ? "border-teal-600 bg-teal-50 dark:border-teal-400 dark:bg-teal-950/60"
                    : "border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-800"
                }`}
              >
                <Text
                  className={`text-center text-xs font-medium ${
                    !isCompoundWeight
                      ? "text-teal-800 dark:text-teal-200"
                      : "text-gray-700 dark:text-gray-300"
                  }`}
                >
                  {t("supplements.ui.modeElemental")}
                </Text>
              </Pressable>
              <Pressable
                testID="supplements-weight-compound"
                accessibilityRole="button"
                onPress={() => setIsCompoundWeight(true)}
                className={`flex-1 rounded-lg border px-2.5 py-2 ${
                  isCompoundWeight
                    ? "border-teal-600 bg-teal-50 dark:border-teal-400 dark:bg-teal-950/60"
                    : "border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-800"
                }`}
              >
                <Text
                  className={`text-center text-xs font-medium ${
                    isCompoundWeight
                      ? "text-teal-800 dark:text-teal-200"
                      : "text-gray-700 dark:text-gray-300"
                  }`}
                >
                  {t("supplements.ui.modeCompound")}
                </Text>
              </Pressable>
            </View>
            {selectedCatalog.elementalGuidanceKey && (
              <Text className="text-xs text-gray-500 dark:text-gray-400">
                {t(selectedCatalog.elementalGuidanceKey)}
              </Text>
            )}
          </View>
        )}


  </>;
};

const SupplementExplicitElementalInput: React.FC<SupplementSectionProps> = ({
  state,
  isDark,
}) => {
  const { t, selectedCatalog, entryMode, explicitElementalText, setExplicitElementalText } = state;
  return <>
        {/* Explicit Elemental Hint / Override */}
        {(selectedCatalog.kind === "mineral" || entryMode === "custom") && (
          <View className="gap-1">
            <Text className="text-xs font-medium text-gray-600 dark:text-gray-300">
              {t("supplements.ui.customElementalHintLabel")}
            </Text>
            <TextInput
              testID="supplements-explicit-elemental-input"
              value={explicitElementalText}
              onChangeText={setExplicitElementalText}
              keyboardType="decimal-pad"
              placeholder={
                entryMode === "custom"
                  ? t("supplements.ui.customElementalHintPlaceholder")
                  : t("supplements.ui.explicitElementalPlaceholder", {
                      unit: t(`supplements.units.${selectedCatalog.canonicalUnit}`),
                    })
              }
              placeholderTextColor={isDark ? "#6B7280" : "#9CA3AF"}
              className="rounded-lg border border-gray-300 bg-gray-50 px-3 py-2 text-xs text-gray-900 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
            />
          </View>
        )}



  </>;
};

export const SupplementDosePreviewSection: React.FC<SupplementSectionProps> = ({
  state,
  isDark,
  compactMinH,
}) => (
  <>
    <SupplementNormalizedPreview state={state} isDark={isDark} />
    <SupplementDoseLimitWarnings state={state} isDark={isDark} />
    <SupplementAddToQueueButton
      state={state}
      isDark={isDark}
      compactMinH={compactMinH}
    />
  </>
);

const SupplementNormalizedPreview: React.FC<SupplementSectionProps> = ({ state }) => {
  const { t, selectedCatalog, dosePreview, ulScopeLabel } = state;
  return <>
        {/* Pure Normalized Preview & NIH ODS UL Guidance */}
        <View className="gap-1 rounded-lg bg-gray-50 p-2.5 dark:bg-gray-800/70">
          <Text
            testID="supplements-converted-preview"
            className="text-xs font-semibold text-gray-800 dark:text-gray-100"
          >
            {t("supplements.ui.convertedPreview", {
              amount: dosePreview.canonicalAmount,
              unit: t(`supplements.units.${dosePreview.canonicalUnit}`),
            })}
          </Text>
          {selectedCatalog.kind === "mineral" &&
            dosePreview.elementalAmount !== null && (
              <Text className="text-xs text-gray-600 dark:text-gray-300">
                {t("supplements.ui.elementalPreview", {
                  amount: dosePreview.elementalAmount,
                  unit: t(`supplements.units.${dosePreview.canonicalUnit}`),
                })}
              </Text>
            )}
          <Text className="text-xs text-gray-500 dark:text-gray-400">
            {selectedCatalog.supplementUl.amount !== null
              ? t("supplements.ui.ulLimitHint", {
                  scope: ulScopeLabel,
                  amount: selectedCatalog.supplementUl.amount,
                  unit: t(
                    `supplements.units.${selectedCatalog.supplementUl.unit}`,
                  ),
                })
              : t("supplements.ui.ulNoneHint")}
          </Text>
        </View>


  </>;
};

const SupplementDoseLimitWarnings: React.FC<SupplementSectionProps> = ({
  state,
  isDark,
}) => {
  const { t, dosePreview } = state;
  return <>
        {dosePreview.ulExceeded && dosePreview.supplementUl !== null && (
          <View
            testID="supplements-ul-exceeded-banner"
            className="flex-row items-start gap-2 rounded-lg border border-red-300 bg-red-50 p-2.5 dark:border-red-800 dark:bg-red-950/50"
          >
            <Ionicons
              name="warning-outline"
              size={16}
              color={isDark ? "#F87171" : "#DC2626"}
            />
            <Text className="flex-1 text-xs font-medium text-red-700 dark:text-red-200">
              {t("supplements.ui.ulExceededWarning", {
                ul: dosePreview.supplementUl,
                unit: t(`supplements.units.${dosePreview.canonicalUnit}`),
              })}
            </Text>
          </View>
        )}

        {dosePreview.ulApproaching && dosePreview.supplementUl !== null && (
          <View
            testID="supplements-ul-approaching-banner"
            className="flex-row items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-2.5 dark:border-amber-800 dark:bg-amber-950/50"
          >
            <Ionicons
              name="alert-circle-outline"
              size={16}
              color={isDark ? "#FBBF24" : "#D97706"}
            />
            <Text className="flex-1 text-xs font-medium text-amber-800 dark:text-amber-200">
              {t("supplements.ui.ulApproachingWarning", {
                ul: dosePreview.supplementUl,
                unit: t(`supplements.units.${dosePreview.canonicalUnit}`),
              })}
            </Text>
          </View>
        )}


  </>;
};

const SupplementAddToQueueButton: React.FC<SupplementSectionProps> = ({
  state,
  isDark,
  compactMinH,
}) => {
  const { t, handleAddToQueue } = state;
  return <>
        <Pressable
          testID="supplements-add-queue-btn"
          accessibilityRole="button"
          onPress={handleAddToQueue}
          style={{ minHeight: compactMinH }}
          className="flex-row items-center justify-center gap-2 rounded-xl bg-teal-600 px-4 py-2.5 dark:bg-teal-500"
        >
          <Ionicons
            name="add-circle-outline"
            size={18}
            color={isDark ? "#030712" : "#FFFFFF"}
          />
          <Text
            className={`text-sm font-semibold ${
              isDark ? "text-gray-950" : "text-white"
            }`}
          >
            {t("supplements.ui.addToQueueBtn")}
          </Text>
        </Pressable>


  </>;
};

export const SupplementQueueSection: React.FC<SupplementSectionProps> = ({
  state,
  isDark,
  compactMinH,
  isSaving,
  saveErrorMessage,
}) => {
  const { t, validationError, queuedItems, handleRemoveQueued, handleSaveQueue } = state;
  return (
    <>
      {/* Inline Validation / Save Error Banner */}
      {(validationError || saveErrorMessage) && (
        <View
          testID="supplements-error-banner"
          className="rounded-xl border border-red-300 bg-red-50 p-3 dark:border-red-800 dark:bg-red-950/50"
        >
          <Text className="text-xs font-semibold text-red-700 dark:text-red-200">
            {validationError ?? saveErrorMessage}
          </Text>
        </View>
      )}

      {/* Queued Supplements List */}
      <View className="gap-2 rounded-xl border border-gray-200 bg-white p-3 dark:border-gray-800 dark:bg-gray-900">
        <Text className="text-sm font-semibold text-gray-900 dark:text-gray-100">
          {t("supplements.ui.queuedTitle", { count: queuedItems.length })}
        </Text>

        {queuedItems.length === 0 ? (
          <Text className="text-xs text-gray-500 dark:text-gray-400">
            {t("supplements.ui.queuedEmpty")}
          </Text>
        ) : (
          <View className="gap-2">
            {queuedItems.map((q) => (
              <View
                key={q.queueId}
                testID={`supplements-queued-item-${q.queueId}`}
                className="flex-row items-center justify-between rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 dark:border-gray-700 dark:bg-gray-800"
              >
                <View className="flex-1 pe-2">
                  <Text className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                    {q.displayName}
                  </Text>
                  <Text className="text-xs text-gray-600 dark:text-gray-300">
                    {q.summaryLine}
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => handleRemoveQueued(q.queueId)}
                  className="rounded-lg p-1.5"
                >
                  <Ionicons
                    name="trash-outline"
                    size={18}
                    color={isDark ? "#F87171" : "#DC2626"}
                  />
                </Pressable>
              </View>
            ))}
          </View>
        )}

        <Pressable
          testID="supplements-save-btn"
          accessibilityRole="button"
          disabled={isSaving}
          onPress={handleSaveQueue}
          style={{ minHeight: compactMinH }}
          className={`mt-1 flex-row items-center justify-center rounded-xl px-4 py-3 ${
            isSaving
              ? "bg-gray-400 dark:bg-gray-700"
              : "bg-green-600 dark:bg-green-500"
          }`}
        >
          <Text className="text-sm font-bold text-white dark:text-gray-950">
            {t("supplements.ui.saveQueueBtn", { count: queuedItems.length })}
          </Text>
        </Pressable>
      </View>
    </>
  );
};

