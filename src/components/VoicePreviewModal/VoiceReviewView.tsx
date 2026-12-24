import React from "react";
import { ScrollView, Text, TouchableOpacity, View } from "react-native";
import { useTranslation } from "react-i18next";
import { ConsumedAtChip } from "@/src/components/ConsumedAtChip";
import type {
  VoiceParsedAlternative,
  VoiceParsedItem,
} from "@/src/utils/voiceMealParser";
import type { VoiceTotals } from "./voicePreviewModel";
import { VoiceReviewItemCard } from "./VoiceReviewItemCard";
import { VoiceTranscriptEditor } from "./VoiceTranscriptEditor";
import { VoiceUnsavedGuardBanner } from "./VoiceUnsavedGuardBanner";

export const VoiceReviewView = ({
  spokenText,
  targetMealLabel,
  editingTranscript,
  isSaving,
  items,
  matchedCount,
  totals,
  draftTranscript,
  canUndo,
  canRedo,
  validationError,
  confirmDiscardOpen,
  textAlign,
  onSetEditingTranscript,
  onChangeDraft,
  onUndoDraft,
  onRedoDraft,
  onReparse,
  onRemoveItem,
  onUpdateQuantity,
  onSelectAlternative,
  onCancel,
  onConfirmDiscard,
  onDismissDiscard,
  onConfirmSave,
}: {
  spokenText: string;
  targetMealLabel?: string;
  editingTranscript: boolean;
  isSaving: boolean;
  items: VoiceParsedItem[];
  matchedCount: number;
  totals: VoiceTotals;
  draftTranscript: string;
  canUndo: boolean;
  canRedo: boolean;
  validationError: "empty" | "too_long" | null;
  confirmDiscardOpen: boolean;
  textAlign: "left" | "right";
  onSetEditingTranscript?: (editing: boolean) => void;
  onChangeDraft: (text: string) => void;
  onUndoDraft: () => void;
  onRedoDraft: () => void;
  onReparse: () => void;
  onRemoveItem: (index: number) => void;
  onUpdateQuantity: (index: number, quantity: number) => void;
  onSelectAlternative: (index: number, alt: VoiceParsedAlternative) => void;
  onCancel: () => void;
  onConfirmDiscard: () => void;
  onDismissDiscard: () => void;
  onConfirmSave: () => void;
}) => {
  const { t } = useTranslation();

  return (
    <View testID="voice-state-review-cards" className="max-h-full">
      <View className="flex-row items-center justify-between pb-2">
        <View className="min-w-0 flex-1 pe-2">
          <Text
            className="text-lg font-bold text-slate-900 dark:text-zinc-100"
            style={{ textAlign }}
          >
            {t("voice.analysisTitle")}
          </Text>
          {targetMealLabel ? (
            <Text
              testID="voice-target-meal-label"
              className="mt-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400"
              style={{ textAlign }}
            >
              {t("home.addMeal.ADDING_TO_MEAL", { meal: targetMealLabel })}
            </Text>
          ) : null}
        </View>
        <TouchableOpacity
          testID="voice-toggle-edit-transcript-btn"
          accessibilityRole="button"
          onPress={() => onSetEditingTranscript?.(!editingTranscript)}
          className="rounded-xl bg-slate-100 px-2.5 py-1.5 dark:bg-zinc-800"
        >
          <Text className="text-xs font-semibold text-slate-700 dark:text-zinc-200">
            {t("voice.edit")}
          </Text>
        </TouchableOpacity>
      </View>

      <View className="mb-2.5">
        <ConsumedAtChip
          variant="form"
          disabled={isSaving}
          testID="voice-consumed-at-chip"
        />
      </View>

      {editingTranscript ? (
        <VoiceTranscriptEditor
          draftTranscript={draftTranscript}
          canUndo={canUndo}
          canRedo={canRedo}
          validationError={validationError}
          textAlign={textAlign}
          onChangeDraft={onChangeDraft}
          onUndoDraft={onUndoDraft}
          onRedoDraft={onRedoDraft}
          onReparse={onReparse}
        />
      ) : spokenText ? (
        <View className="mb-3 rounded-2xl bg-slate-100 px-3 py-2 dark:bg-zinc-800">
          <Text
            className="text-xs text-slate-600 dark:text-zinc-300"
            style={{ textAlign }}
          >
            {spokenText}
          </Text>
        </View>
      ) : null}

      {confirmDiscardOpen ? (
        <VoiceUnsavedGuardBanner
          onDismissDiscard={onDismissDiscard}
          onConfirmDiscard={onConfirmDiscard}
        />
      ) : null}

      <ScrollView
        className="mb-3"
        style={{ maxHeight: 340 }}
        showsVerticalScrollIndicator={false}
      >
        {items.map((item, idx) => (
          <VoiceReviewItemCard
            key={`${item.matched_meal_id ?? "unmatched"}-${idx}-${item.raw_name}`}
            item={item}
            idx={idx}
            textAlign={textAlign}
            onRemoveItem={onRemoveItem}
            onUpdateQuantity={onUpdateQuantity}
            onSelectAlternative={onSelectAlternative}
          />
        ))}
      </ScrollView>

      {matchedCount > 0 ? (
        <View
          testID="voice-review-totals"
          className="mb-3 flex-row items-center justify-between rounded-2xl bg-slate-100 px-3.5 py-2.5 dark:bg-zinc-800"
        >
          <Text className="text-xs font-bold text-slate-700 dark:text-zinc-200">
            {t("voice.totalLabel")}
          </Text>
          <Text
            style={{ fontVariant: ["tabular-nums"] }}
            className="text-xs font-bold text-emerald-700 dark:text-emerald-300"
          >
            {t("voice.totalsSummary", {
              calories: Math.round(totals.calories),
              protein: Math.round(totals.protein),
              carbs: Math.round(totals.carbs),
              fat: Math.round(totals.fat),
            })}
          </Text>
        </View>
      ) : null}

      <View className="flex-row gap-2.5">
        <TouchableOpacity
          testID="voice-review-cancel-btn"
          accessibilityRole="button"
          onPress={onCancel}
          disabled={isSaving}
          className="flex-1 items-center rounded-2xl bg-slate-100 py-3 dark:bg-zinc-800"
        >
          <Text className="font-semibold text-slate-700 dark:text-zinc-200">
            {t("voice.cancel")}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          testID="voice-review-save-btn"
          accessibilityRole="button"
          onPress={onConfirmSave}
          disabled={isSaving || matchedCount === 0}
          className={`flex-1 items-center rounded-2xl py-3 ${
            isSaving || matchedCount === 0
              ? "bg-emerald-600/50"
              : "bg-emerald-600"
          }`}
        >
          <Text className="font-bold text-white">
            {isSaving
              ? t("voice.saving")
              : t("voice.saveCount", { count: matchedCount })}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};
