import { useTranslation } from "react-i18next";
import { Text, TouchableOpacity, View } from "react-native";
import type { ActiveUnitValue, UnitField } from "./types";

const UNIT_CHOICES: Record<
  UnitField,
  { key: ActiveUnitValue; labelKey: string }[]
> = {
  weight: [
    { key: "kg", labelKey: "onboarding.unitNames.kg" },
    { key: "lb", labelKey: "onboarding.unitNames.lb" },
    { key: "st", labelKey: "onboarding.unitNames.st" },
  ],
  height: [
    { key: "cm", labelKey: "onboarding.unitNames.cm" },
    { key: "in", labelKey: "onboarding.unitNames.in" },
    { key: "ft", labelKey: "onboarding.unitNames.ft" },
  ],
  age: [
    { key: "yrs", labelKey: "onboarding.unitNames.yrs" },
    { key: "birthYear", labelKey: "onboarding.unitNames.birthYear" },
    { key: "months", labelKey: "onboarding.unitNames.months" },
  ],
};

export function UnitSelectorPanel({
  activeSelector,
  selectedUnit,
  onSelectUnit,
}: {
  activeSelector: UnitField;
  selectedUnit: ActiveUnitValue;
  onSelectUnit: (unit: ActiveUnitValue) => void;
}) {
  const { t } = useTranslation();
  return (
    <View className="gap-1.5 rounded-xl border border-emerald-200 bg-white p-2.5 dark:border-emerald-800/60 dark:bg-gray-800">
      <Text className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">
        {t(`onboarding.selectUnitFor.${activeSelector}`)}
      </Text>
      <View className="flex-row flex-wrap gap-1.5">
        {UNIT_CHOICES[activeSelector].map((choice) => {
          const selected = selectedUnit === choice.key;
          return (
            <TouchableOpacity
              key={choice.key}
              activeOpacity={0.8}
              onPress={() => onSelectUnit(choice.key)}
              className={`rounded-lg border px-2.5 py-1.5 ${
                selected
                  ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-950/60"
                  : "border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-900"
              }`}
            >
              <Text
                className={`text-xs font-semibold ${
                  selected
                    ? "text-emerald-700 dark:text-emerald-300"
                    : "text-gray-700 dark:text-gray-300"
                }`}
              >
                {t(choice.labelKey)}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}
