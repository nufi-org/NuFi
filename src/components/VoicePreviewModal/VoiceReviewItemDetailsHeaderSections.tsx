import React from "react";
import { Text, TouchableOpacity, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { formatVoiceNumber } from "./voicePreviewModel";
import { VoiceReviewInlineCandidateList } from "./VoiceReviewItemControls";
import type { VoiceReviewItemPresentation } from "./voiceReviewItemModel";
import type { VoiceReviewItemCardProps } from "./voiceReviewItemTypes";
import type { VoiceReviewItemCardController } from "./useVoiceReviewItemCard";

interface CardSectionProps {
  card: VoiceReviewItemCardController;
  props: VoiceReviewItemCardProps;
}

const shouldShowAction = ({
  card,
  hasHandler,
  kind,
}: {
  card: VoiceReviewItemCardController;
  hasHandler: boolean;
  kind: "confirm" | "unconfirm";
}): boolean => {
  if (!hasHandler) return false;
  if (kind === "confirm") {
    if (!card.showVerify) return false;
    return !card.isConfirmed;
  }
  return card.isConfirmed;
};

const ConfirmActionButton = ({ card, props }: CardSectionProps) => {
  const { t } = useTranslation();
  const { idx, onConfirmItem, onUnconfirmItem } = props;
  const confirmVisible = shouldShowAction({
    card,
    hasHandler: Boolean(onConfirmItem),
    kind: "confirm",
  });
  if (confirmVisible) {
    return (
      <TouchableOpacity
        testID={`voice-confirm-item-${idx}`}
        accessibilityRole="button"
        onPress={() => onConfirmItem?.()}
        className="flex-row items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5"
      >
        <Ionicons name="checkmark" size={14} color="#ffffff" />
        <Text className="text-xs font-bold text-white">
          {t("voice.confirmItem")}
        </Text>
      </TouchableOpacity>
    );
  }

  const unconfirmVisible = shouldShowAction({
    card,
    hasHandler: Boolean(onUnconfirmItem),
    kind: "unconfirm",
  });
  if (unconfirmVisible) {
    return (
      <TouchableOpacity
        testID={`voice-unconfirm-item-${idx}`}
        accessibilityRole="button"
        onPress={() => onUnconfirmItem?.()}
        className="rounded-xl border border-emerald-300 bg-white px-2.5 py-1 dark:border-emerald-800 dark:bg-zinc-900"
      >
        <Text className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
          {t("voice.undoConfirm")}
        </Text>
      </TouchableOpacity>
    );
  }

  return null;
};

export const VoiceReviewItemTopBar = ({ card, props }: CardSectionProps) => {
  const { t } = useTranslation();
  const { item } = props;
  const hasInlineSwap =
    card.inlineCandidates.length > 0 || Boolean(props.onManualSearch);
  const swapLabelKey = card.swapPickerOpen
    ? "voice.hideSwap"
    : "voice.quickSwap";

  return (
    <View className="mt-2 flex-row flex-wrap items-center justify-between gap-2">
      <View className="flex-row flex-wrap items-center gap-1.5">
        <ConfirmActionButton card={card} props={props} />

        {hasInlineSwap ? (
          <TouchableOpacity
            testID={`voice-swap-toggle-${props.idx}`}
            accessibilityRole="button"
            accessibilityState={{
              expanded: card.shouldShowInlineCandidatePicker,
            }}
            onPress={card.toggleSwapPicker}
            className="flex-row items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1 dark:border-zinc-700 dark:bg-zinc-900"
          >
            <Ionicons
              name="swap-horizontal-outline"
              size={13}
              color="#475569"
            />
            <Text className="text-[11px] font-semibold text-slate-700 dark:text-zinc-200">
              {t(swapLabelKey)}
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
  );
};

export const VoiceReviewItemInlinePicker = ({
  card,
  props,
}: CardSectionProps) => {
  if (!card.shouldShowInlineCandidatePicker) return null;
  return (
    <VoiceReviewInlineCandidateList
      idx={props.idx}
      inlineCandidates={card.inlineCandidates}
      onManualSearch={props.onManualSearch}
      onSelectCandidate={card.handleSelectCandidate}
      onManualSearchPress={card.handleManualSearchPress}
      textAlign={props.textAlign}
      borderClass="border-amber-300 dark:border-amber-800"
      titleClass="text-amber-800 dark:text-amber-300"
    />
  );
};

interface VoiceReviewItemHintsProps {
  card: VoiceReviewItemCardController;
  props: VoiceReviewItemCardProps;
  presentation: VoiceReviewItemPresentation;
}

export const VoiceReviewItemHints = ({
  card,
  props,
  presentation,
}: VoiceReviewItemHintsProps) => {
  const { t } = useTranslation();
  const { item, idx, textAlign } = props;
  const excludedModifiers = item.excluded_modifiers ?? [];
  const hasExcludedModifiers = excludedModifiers.length > 0;
  const showRawName = Boolean(
    item.raw_name && item.raw_name !== presentation.displayName,
  );

  return (
    <>
      {showRawName ? (
        <Text
          className="mt-1.5 text-[11px] text-slate-500 dark:text-zinc-400"
          style={{ textAlign }}
        >
          {t("voice.rawSpoken", { name: item.raw_name })}
        </Text>
      ) : null}

      {card.showVerify ? (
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

      {hasExcludedModifiers ? (
        <Text
          testID={`voice-excluded-note-${idx}`}
          className="mt-1 text-[11px] font-medium text-slate-600 dark:text-zinc-300"
          style={{ textAlign }}
        >
          {t("voice.excludedNote", {
            items: excludedModifiers.join(", "),
          })}
        </Text>
      ) : null}
    </>
  );
};

export const VoiceReviewItemMacroSummary = ({
  presentation,
}: {
  presentation: VoiceReviewItemPresentation;
}) => (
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
);
