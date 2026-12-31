import React from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import type { EditMealItemDraftController } from "../useEditMealItemDraft";
import { QUICK_QUANTITIES } from "../useEditMealItemDraft";
import { PORTION_QUANTITY_BOUNDS } from "@/src/utils/portionQuantity";

type IoniconName = React.ComponentProps<typeof Ionicons>["name"];

const StepperButton: React.FC<{
  testID: string;
  accessibilityLabel: string;
  disabled: boolean;
  onPress: () => void;
  size: number;
  isDark: boolean;
  iconName: IoniconName;
}> = ({
  testID,
  accessibilityLabel,
  disabled,
  onPress,
  size,
  isDark,
  iconName,
}) => (
  <Pressable
    testID={testID}
    accessibilityRole="button"
    accessibilityLabel={accessibilityLabel}
    disabled={disabled}
    onPress={onPress}
    style={{ width: size, height: size }}
    className="shrink-0 items-center justify-center rounded-xl border border-gray-300 bg-gray-50 active:opacity-80 dark:border-gray-700 dark:bg-gray-800"
  >
    <Ionicons
      name={iconName}
      size={20}
      color={isDark ? "#F3F4F6" : "#111827"}
    />
  </Pressable>
);

const PresetQuantityButton: React.FC<{
  preset: number;
  active: boolean;
  onPress: (preset: number) => void;
  t: EditMealItemDraftController["t"];
  minHeight: number;
  paddingHorizontal: number;
  paddingVertical: number;
}> = ({ preset, active, onPress, t, minHeight, paddingHorizontal, paddingVertical }) => (
  <Pressable
    testID={`edit-meal-qty-preset-${preset}`}
    accessibilityRole="button"
    accessibilityState={{ selected: active }}
    onPress={() => onPress(preset)}
    style={{ minHeight, paddingHorizontal, paddingVertical }}
    className={`flex-1 items-center justify-center rounded-lg border ${
      active
        ? "border-emerald-600 bg-emerald-50 dark:border-emerald-500 dark:bg-emerald-950/50"
        : "border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-800"
    }`}
  >
    <Text
      style={{ fontVariant: ["tabular-nums"] }}
      className={`text-xs font-bold ${
        active
          ? "text-emerald-700 dark:text-emerald-300"
          : "text-gray-700 dark:text-gray-300"
      }`}
    >
      {t("daySummary.quantityBadge", { multiplier: preset })}
    </Text>
  </Pressable>
);

export const QuantityEditorCard: React.FC<{
  draft: EditMealItemDraftController;
  isPending: boolean;
}> = ({ draft, isPending }) => {
  const { t, isDark, stepperBtnSize, modeTokens } = draft;
  const actionMinHeight = Math.max(44, modeTokens.surfaces.modal.minTargetSize);
  const fineStep = PORTION_QUANTITY_BOUNDS.fineStep;
  const decrement = () => draft.handleStepQty(-fineStep);
  const increment = () => draft.handleStepQty(fineStep);

  return (
    <View style={{ gap: modeTokens.surfaces.modal.gap }}>
      <Text
        className="font-semibold text-gray-700 dark:text-gray-300"
        style={{ fontSize: Math.max(11, Math.round(12 * modeTokens.fontScale)) }}
      >
        {t("daySummary.quantityLabel")}
      </Text>
      <View
        className="w-full min-w-0 flex-row items-center"
        style={{ gap: modeTokens.spacing.sm }}
      >
        <StepperButton
          testID="edit-meal-qty-dec"
          accessibilityLabel={t("daySummary.decreaseQty")}
          disabled={isPending}
          onPress={decrement}
          size={stepperBtnSize}
          isDark={isDark}
          iconName="remove"
        />
        <TextInput
          testID="edit-meal-qty-input"
          value={draft.qtyInput}
          onChangeText={draft.handleQtyTextChange}
          keyboardType="decimal-pad"
          accessibilityLabel={t("daySummary.quantityLabel")}
          style={{
            height: Math.max(44, stepperBtnSize),
            minWidth: 0,
            fontVariant: ["tabular-nums"],
            fontSize: Math.max(14, Math.round(16 * modeTokens.fontScale)),
          }}
          className="min-w-0 flex-1 rounded-xl border border-gray-300 bg-white px-3 text-center text-base font-bold text-gray-900 dark:border-gray-700 dark:bg-gray-800 dark:text-white"
        />
        <StepperButton
          testID="edit-meal-qty-inc"
          accessibilityLabel={t("daySummary.increaseQty")}
          disabled={isPending}
          onPress={increment}
          size={stepperBtnSize}
          isDark={isDark}
          iconName="add"
        />
      </View>

      <View className="flex-row" style={{ gap: modeTokens.spacing.sm }}>
        {QUICK_QUANTITIES.map((preset) => {
          const active =
            draft.isValidQty && Math.abs(draft.effectiveQty - preset) < 0.01;
          return (
            <PresetQuantityButton
              key={preset}
              preset={preset}
              active={active}
              onPress={draft.handleSelectPresetQty}
              t={t}
              minHeight={actionMinHeight}
              paddingHorizontal={modeTokens.spacing.sm}
              paddingVertical={modeTokens.spacing.xs}
            />
          );
        })}
      </View>

      {!draft.isValidQty && (
        <Text className="text-xs font-medium text-red-600 dark:text-red-400">
          {t("daySummary.invalidQuantity")}
        </Text>
      )}
    </View>
  );
};
