import React from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { useTranslation } from "react-i18next";
import {
  mapMeasurementTypeToVoiceUnit,
  type VoiceParsedItem,
} from "@/src/utils/voiceMealParser";
import type { FoodMeasurement } from "@/src/utils/voiceMatcher";
import { formatVoiceChipLabel } from "./voicePreviewModel";
import type { VoiceReviewItemPresentation } from "./voiceReviewItemModel";
import type { VoiceReviewItemCardProps } from "./voiceReviewItemTypes";
import type { VoiceReviewItemCardController } from "./useVoiceReviewItemCard";

interface VoiceReviewPortionProps {
  card: VoiceReviewItemCardController;
  props: VoiceReviewItemCardProps;
  presentation: VoiceReviewItemPresentation;
}

interface VoiceReviewChipsProps {
  props: VoiceReviewItemCardProps;
  presentation: VoiceReviewItemPresentation;
}

const isPortionSelected = (
  item: VoiceParsedItem,
  measurement: FoodMeasurement,
  mappedUnit: ReturnType<typeof mapMeasurementTypeToVoiceUnit>,
): boolean => {
  const matchedId = item.matched_portion?.id;
  if (matchedId && measurement.id) {
    return matchedId === measurement.id;
  }
  if (item.matched_portion) return false;
  if (item.unit !== mappedUnit) return false;
  if (mappedUnit !== "gram") return true;
  return Math.round(measurement.unit) === 1;
};

const resolvePortionLabel = (
  measurement: FoodMeasurement,
  isRTL: boolean,
): string => {
  if (isRTL) {
    return (
      measurement.description_ar ??
      measurement.description_en ??
      measurement.description
    );
  }
  return measurement.description_en ?? measurement.description;
};

export const VoiceReviewItemPortionSwitch = ({
  card,
  props,
  presentation,
}: VoiceReviewPortionProps) => {
  const { t, i18n } = useTranslation();
  const isRTL = i18n.dir() === "rtl";
  const { item, idx, textAlign, onSwitchPortion, onFocusItem } = props;
  const { portionOptions } = card;

  const portionCue = presentation.portionCueKey ? (
    <Text
      testID={`voice-portion-cue-${idx}`}
      className="mt-1.5 text-[11px] text-slate-500 dark:text-zinc-400"
      style={{ textAlign }}
    >
      {t(presentation.portionCueKey)}
    </Text>
  ) : null;

  if (!onSwitchPortion || portionOptions.length < 2) {
    return portionCue;
  }

  return (
    <>
      {portionCue}
      <View className="mt-2 flex-row flex-wrap items-center gap-1.5">
        <Text className="text-[11px] font-semibold text-slate-600 dark:text-zinc-300">
          {t("voice.switchUnitLabel")}
        </Text>
        {portionOptions.map((measurement, mIdx) => {
          const mapped = mapMeasurementTypeToVoiceUnit(measurement.type);
          const isSelected = isPortionSelected(item, measurement, mapped);
          const label = resolvePortionLabel(measurement, isRTL);
          return (
            <TouchableOpacity
              key={`${idx}-unit-${measurement.id ?? mIdx}`}
              testID={`voice-unit-chip-${idx}-${measurement.id ?? mIdx}`}
              accessibilityRole="button"
              accessibilityState={{ selected: isSelected }}
              onPress={() => {
                onFocusItem?.();
                onSwitchPortion(idx, measurement);
              }}
              className={`rounded-xl px-2.5 py-1 ${
                isSelected
                  ? "bg-teal-600"
                  : "border border-slate-200 bg-white dark:border-zinc-700 dark:bg-zinc-900"
              }`}
            >
              <Text
                className={`text-[11px] font-semibold ${
                  isSelected
                    ? "text-white"
                    : "text-slate-700 dark:text-zinc-200"
                }`}
              >
                {label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </>
  );
};

export const VoiceReviewItemQuantityChips = ({
  props,
  presentation,
}: VoiceReviewChipsProps) => {
  const { item, idx, onFocusItem, onUpdateQuantity } = props;

  return (
    <View className="mt-2.5 flex-row flex-wrap gap-1.5">
      {item.quick_options.map((chipQty) => {
        const isSelected = Math.abs(item.quantity - chipQty) < 0.001;
        return (
          <TouchableOpacity
            key={`${idx}-chip-${chipQty}`}
            testID={`voice-qty-chip-${idx}-${chipQty}`}
            accessibilityRole="button"
            accessibilityState={{ selected: isSelected }}
            onPress={() => {
              onFocusItem?.();
              onUpdateQuantity(idx, chipQty);
            }}
            className={`rounded-xl px-3 py-1.5 ${
              isSelected
                ? "bg-emerald-600"
                : "border border-slate-200 bg-white dark:border-zinc-700 dark:bg-zinc-900"
            }`}
          >
            <Text
              style={{
                fontVariant: ["tabular-nums"],
                writingDirection: "ltr",
              }}
              className={`text-xs font-bold ${
                isSelected
                  ? "text-white"
                  : "text-slate-700 dark:text-zinc-200"
              }`}
            >
              {formatVoiceChipLabel(chipQty, item.unit, presentation.unitText)}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
};
