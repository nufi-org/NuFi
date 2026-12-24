import React from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { localizeFoodDisplayName } from "@/src/utils/usdaDatabase";
import {
  VoiceMealUnit,
  VoiceParsedAlternative,
  VoiceParsedItem,
  computeVoiceItemMultiplier,
} from "@/src/utils/voiceMealParser";
import {
  formatVoiceChipLabel,
  formatVoiceNumber,
  shouldShowVerifyBadge,
} from "./voicePreviewModel";

export const VoiceReviewItemCard = ({
  item,
  idx,
  textAlign,
  onRemoveItem,
  onUpdateQuantity,
  onSelectAlternative,
}: {
  item: VoiceParsedItem;
  idx: number;
  textAlign: "left" | "right";
  onRemoveItem: (index: number) => void;
  onUpdateQuantity: (index: number, quantity: number) => void;
  onSelectAlternative: (index: number, alt: VoiceParsedAlternative) => void;
}) => {
  const { t, i18n } = useTranslation();
  const matchedFood = item.matched_food ?? null;
  const unitLabel = (unit: VoiceMealUnit): string => t(`voice.units.${unit}`);

  if (!item.matched_meal_id || !matchedFood) {
    return (
      <View
        testID={`voice-unmatched-card-${idx}`}
        className="mb-2.5 rounded-2xl border border-amber-200 bg-amber-50/70 p-3 dark:border-amber-900/60 dark:bg-amber-950/30"
      >
        <View className="flex-row items-center justify-between">
          <Text
            className="flex-1 text-sm font-bold text-amber-900 dark:text-amber-200"
            style={{ textAlign }}
          >
            {t("voice.unmatchedItem", {
              title: t("voice.unmatchedTitle"),
              name: item.raw_name,
            })}
          </Text>
          <TouchableOpacity
            onPress={() => onRemoveItem(idx)}
            accessibilityRole="button"
            accessibilityLabel={t("voice.removeItem")}
            className="p-1"
          >
            <Ionicons name="close-circle" size={18} color="#d97706" />
          </TouchableOpacity>
        </View>

        {item.alternatives.length > 0 ? (
          <View className="mt-2">
            <Text
              className="mb-1.5 text-xs font-medium text-amber-800 dark:text-amber-300"
              style={{ textAlign }}
            >
              {t("voice.alternativesTitle")}
            </Text>
            <View className="flex-row flex-wrap gap-1.5">
              {item.alternatives.map((alt) => (
                <TouchableOpacity
                  key={alt.id}
                  testID={`voice-alt-${idx}-${alt.id}`}
                  accessibilityRole="button"
                  onPress={() => onSelectAlternative(idx, alt)}
                  className="rounded-xl border border-amber-300 bg-white px-2.5 py-1.5 dark:border-amber-800 dark:bg-zinc-900"
                >
                  <Text className="text-xs font-semibold text-slate-800 dark:text-zinc-100">
                    {localizeFoodDisplayName(alt, i18n.language)}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        ) : null}
      </View>
    );
  }

  const mult = computeVoiceItemMultiplier(item);
  const showVerify = shouldShowVerifyBadge(item);
  const verifyHint = item.was_self_corrected
    ? t("voice.correctedHint")
    : item.is_default_quantity
      ? t("voice.defaultQtyHint")
      : t("voice.lowConfidenceHint");
  const displayName = localizeFoodDisplayName(matchedFood, i18n.language);
  const kcal = Math.round(matchedFood.calories * mult);
  const protein = Math.round(matchedFood.protein * mult * 10) / 10;
  const carbs = Math.round(matchedFood.carbs * mult * 10) / 10;
  const fat = Math.round(matchedFood.fat * mult * 10) / 10;
  const unitText = unitLabel(item.unit);
  const qtyLabel = `${formatVoiceNumber(item.quantity)} ${unitText}`;
  const caloriesLabel = `${kcal} ${t("voice.calories")}`;

  return (
    <View
      testID={`voice-meal-card-${idx}`}
      className="mb-2.5 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-3 dark:border-emerald-900/60 dark:bg-emerald-950/30"
    >
      <View className="flex-row items-start justify-between gap-2">
        <View className="flex-1">
          <View className="flex-row flex-wrap items-center gap-1.5">
            <Text
              className="text-sm font-bold text-slate-900 dark:text-zinc-100"
              style={{ textAlign }}
            >
              {displayName}
            </Text>
            {showVerify ? (
              <View
                testID={`voice-verify-badge-${idx}`}
                className="rounded-lg bg-amber-100 px-2 py-0.5 dark:bg-amber-900/60"
              >
                <Text className="text-[11px] font-bold text-amber-800 dark:text-amber-200">
                  {t("voice.verifyBadge")}
                </Text>
              </View>
            ) : null}
          </View>
          {item.raw_name && item.raw_name !== displayName ? (
            <Text
              className="mt-0.5 text-[11px] text-slate-500 dark:text-zinc-400"
              style={{ textAlign }}
            >
              {t("voice.rawSpoken", { name: item.raw_name })}
            </Text>
          ) : null}
        </View>

        <View className="flex-row items-center gap-1.5">
          <View className="rounded-xl bg-white px-2.5 py-1 dark:bg-zinc-900">
            <Text
              testID={`voice-card-qty-${idx}`}
              style={{ fontVariant: ["tabular-nums"], writingDirection: "ltr" }}
              className="text-xs font-bold text-emerald-700 dark:text-emerald-300"
            >
              {qtyLabel}
            </Text>
          </View>
          <TouchableOpacity
            testID={`voice-remove-item-${idx}`}
            onPress={() => onRemoveItem(idx)}
            accessibilityRole="button"
            accessibilityLabel={t("voice.removeItem")}
            className="p-0.5"
          >
            <Ionicons name="close-circle-outline" size={19} color="#64748b" />
          </TouchableOpacity>
        </View>
      </View>

      {showVerify ? (
        <Text
          className="mt-1 text-[11px] font-medium text-amber-700 dark:text-amber-300"
          style={{ textAlign }}
        >
          {verifyHint}
        </Text>
      ) : null}

      <View className="mt-2 flex-row flex-wrap items-center justify-between gap-x-2 gap-y-0.5 rounded-xl bg-white/80 px-2.5 py-1.5 dark:bg-zinc-900/60">
        <Text
          style={{ fontVariant: ["tabular-nums"] }}
          className="text-xs font-bold text-emerald-800 dark:text-emerald-300"
        >
          {caloriesLabel}
        </Text>
        <Text
          style={{ fontVariant: ["tabular-nums"] }}
          className="text-[11px] font-medium text-slate-600 dark:text-zinc-300"
        >
          {t("voice.macrosSummary", { protein, carbs, fat })}
        </Text>
      </View>

      <View className="mt-2.5 flex-row flex-wrap gap-1.5">
        {item.quick_options.map((chipQty) => {
          const isSelected = Math.abs(item.quantity - chipQty) < 0.001;
          return (
            <TouchableOpacity
              key={`${idx}-chip-${chipQty}`}
              testID={`voice-qty-chip-${idx}-${chipQty}`}
              accessibilityRole="button"
              accessibilityState={{ selected: isSelected }}
              onPress={() => onUpdateQuantity(idx, chipQty)}
              className={`rounded-xl px-3 py-1.5 ${
                isSelected
                  ? "bg-emerald-600"
                  : "border border-slate-200 bg-white dark:border-zinc-700 dark:bg-zinc-900"
              }`}
            >
              <Text
                style={{ fontVariant: ["tabular-nums"], writingDirection: "ltr" }}
                className={`text-xs font-bold ${
                  isSelected
                    ? "text-white"
                    : "text-slate-700 dark:text-zinc-200"
                }`}
              >
                {formatVoiceChipLabel(chipQty, item.unit, unitText)}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
};
