import React from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { mapMeasurementTypeToVoiceUnit } from "@/src/utils/voiceMealParser";
import {
  formatVoiceChipLabel,
  formatVoiceNumber,
} from "./voicePreviewModel";
import { VoiceReviewInlineCandidateList } from "./VoiceReviewItemControls";
import type { VoiceReviewItemPresentation } from "./voiceReviewItemModel";
import type { VoiceReviewItemCardProps } from "./voiceReviewItemTypes";
import type { VoiceReviewItemCardController } from "./useVoiceReviewItemCard";

interface VoiceReviewItemDetailsProps {
  card: VoiceReviewItemCardController;
  props: VoiceReviewItemCardProps;
  presentation: VoiceReviewItemPresentation;
}

export const VoiceReviewItemDetails = ({
  card,
  props,
  presentation,
}: VoiceReviewItemDetailsProps) => {
  const { t, i18n } = useTranslation();
  const isRTL = i18n.dir() === "rtl";
  const {
    item,
    idx,
    textAlign,
    onConfirmItem,
    onUnconfirmItem,
    onFocusItem,
    onSwitchPortion,
    onUpdateQuantity,
    onManualSearch,
  } = props;
  const {
    showVerify,
    inlineCandidates,
    shouldShowInlineCandidatePicker,
    portionOptions,
  } = card;

  return (
    <View testID={`voice-expanded-body-${idx}`}>
      {/* Top-reachable primary confirmation & quick-swap bar */}
      <View className="mt-2 flex-row flex-wrap items-center justify-between gap-2">
        <View className="flex-row flex-wrap items-center gap-1.5">
          {showVerify && !card.isConfirmed && onConfirmItem ? (
            <TouchableOpacity
              testID={`voice-confirm-item-${idx}`}
              accessibilityRole="button"
              onPress={onConfirmItem}
              className="flex-row items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5"
            >
              <Ionicons name="checkmark" size={14} color="#ffffff" />
              <Text className="text-xs font-bold text-white">
                {t("voice.confirmItem")}
              </Text>
            </TouchableOpacity>
          ) : card.isConfirmed && onUnconfirmItem ? (
            <TouchableOpacity
              testID={`voice-unconfirm-item-${idx}`}
              accessibilityRole="button"
              onPress={onUnconfirmItem}
              className="rounded-xl border border-emerald-300 bg-white px-2.5 py-1 dark:border-emerald-800 dark:bg-zinc-900"
            >
              <Text className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                {t("voice.undoConfirm")}
              </Text>
            </TouchableOpacity>
          ) : null}

          {inlineCandidates.length > 0 || onManualSearch ? (
            <TouchableOpacity
              testID={`voice-swap-toggle-${idx}`}
              accessibilityRole="button"
              accessibilityState={{ expanded: shouldShowInlineCandidatePicker }}
              onPress={card.toggleSwapPicker}
              className="flex-row items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1 dark:border-zinc-700 dark:bg-zinc-900"
            >
              <Ionicons name="swap-horizontal-outline" size={13} color="#475569" />
              <Text className="text-[11px] font-semibold text-slate-700 dark:text-zinc-200">
                {t(card.swapPickerOpen ? "voice.hideSwap" : "voice.quickSwap")}
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>

        {item.size_defaulted ? (
          <Text className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
            {t("voice.sizeDefaultedCue")}
          </Text>
        ) : item.resolved_from_context ? (
          <Text className="text-[11px] font-medium text-teal-700 dark:text-teal-300">
            {t("voice.subPartBoundCue")}
          </Text>
        ) : null}
      </View>

      {shouldShowInlineCandidatePicker ? (
        <VoiceReviewInlineCandidateList
          idx={idx}
          inlineCandidates={inlineCandidates}
          onManualSearch={onManualSearch}
          onSelectCandidate={card.handleSelectCandidate}
          onManualSearchPress={card.handleManualSearchPress}
          textAlign={textAlign}
          borderClass="border-amber-300 dark:border-amber-800"
          titleClass="text-amber-800 dark:text-amber-300"
        />
      ) : null}

      {item.raw_name && item.raw_name !== presentation.displayName ? (
        <Text
          className="mt-1.5 text-[11px] text-slate-500 dark:text-zinc-400"
          style={{ textAlign }}
        >
          {t("voice.rawSpoken", { name: item.raw_name })}
        </Text>
      ) : null}

      {showVerify ? (
        <Text
          className="mt-1 text-[11px] font-medium text-amber-700 dark:text-amber-300"
          style={{ textAlign }}
        >
          {presentation.verifyHint}
        </Text>
      ) : null}

      {item.quantity_range ? (
        <Text
          testID={`voice-range-hint-${idx}`}
          className="mt-1 text-[11px] font-medium text-sky-700 dark:text-sky-300"
          style={{ textAlign }}
        >
          {t("voice.rangeHint", {
            min: formatVoiceNumber(item.quantity_range.min),
            max: formatVoiceNumber(item.quantity_range.max),
          })}
        </Text>
      ) : null}

      {item.excluded_modifiers && item.excluded_modifiers.length > 0 ? (
        <Text
          testID={`voice-excluded-note-${idx}`}
          className="mt-1 text-[11px] font-medium text-slate-600 dark:text-zinc-300"
          style={{ textAlign }}
        >
          {t("voice.excludedNote", {
            items: item.excluded_modifiers.join(", "),
          })}
        </Text>
      ) : null}

      <View className="mt-2 flex-row flex-wrap items-center justify-between gap-x-2 gap-y-0.5 rounded-xl bg-white/80 px-2.5 py-1.5 dark:bg-zinc-900/60">
        <Text
          style={{ fontVariant: ["tabular-nums"] }}
          className="text-xs font-bold text-emerald-800 dark:text-emerald-300"
        >
          {presentation.caloriesLabel}
        </Text>
        <Text
          style={{ fontVariant: ["tabular-nums"] }}
          className="text-[11px] font-medium text-slate-600 dark:text-zinc-300"
        >
          {presentation.macrosSummaryLabel}
        </Text>
      </View>

      {presentation.portionCueKey ? (
        <Text
          testID={`voice-portion-cue-${idx}`}
          className="mt-1.5 text-[11px] text-slate-500 dark:text-zinc-400"
          style={{ textAlign }}
        >
          {t(presentation.portionCueKey)}
        </Text>
      ) : null}

      {onSwitchPortion && portionOptions.length >= 2 ? (
        <View className="mt-2 flex-row flex-wrap items-center gap-1.5">
          <Text className="text-[11px] font-semibold text-slate-600 dark:text-zinc-300">
            {t("voice.switchUnitLabel")}
          </Text>
          {portionOptions.map((m, mIdx) => {
            const mapped = mapMeasurementTypeToVoiceUnit(m.type);
            const isSelected =
              (item.matched_portion?.id &&
                m.id &&
                item.matched_portion.id === m.id) ||
              (!item.matched_portion &&
                item.unit === mapped &&
                ((mapped === "gram" && Math.round(m.unit) === 1) ||
                  mapped !== "gram"));
            const label = isRTL
              ? (m.description_ar ?? m.description_en ?? m.description)
              : (m.description_en ?? m.description);
            return (
              <TouchableOpacity
                key={`${idx}-unit-${m.id ?? mIdx}`}
                testID={`voice-unit-chip-${idx}-${m.id ?? mIdx}`}
                accessibilityRole="button"
                accessibilityState={{ selected: Boolean(isSelected) }}
                onPress={() => {
                  onFocusItem?.();
                  onSwitchPortion(idx, m);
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
      ) : null}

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
    </View>
  );
};
