import React, { useState } from "react";
import { Text, TextInput, TouchableOpacity, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { VoiceHiddenCalorieSuggestion } from "@/src/utils/voiceMealParser";
import type { VoiceTotals } from "./voicePreviewModel";

interface VoiceReviewFooterProps {
  hiddenSuggestions?: VoiceHiddenCalorieSuggestion[];
  onAddCompanionSuggestion?: (suggestion: VoiceHiddenCalorieSuggestion) => void;
  editingTranscript: boolean;
  itemsCount: number;
  textAlign: "left" | "right";
  onApplyFollowUp?: (commandText: string) => Promise<boolean> | boolean;
  matchedCount: number;
  totals: VoiceTotals;
  isSaving: boolean;
  onCancel: () => void;
  onConfirmSave: () => void;
}

export const VoiceReviewFooter = ({
  hiddenSuggestions,
  onAddCompanionSuggestion,
  editingTranscript,
  itemsCount,
  textAlign,
  onApplyFollowUp,
  matchedCount,
  totals,
  isSaving,
  onCancel,
  onConfirmSave,
}: VoiceReviewFooterProps) => {
  const { t } = useTranslation();
  const [followUpText, setFollowUpText] = useState("");
  const [applyingFollowUp, setApplyingFollowUp] = useState(false);

  const handleFollowUpSubmit = async () => {
    const trimmed = followUpText.trim();
    if (!trimmed || !onApplyFollowUp || applyingFollowUp) return;
    setApplyingFollowUp(true);
    try {
      const ok = await onApplyFollowUp(trimmed);
      if (ok) setFollowUpText("");
    } finally {
      setApplyingFollowUp(false);
    }
  };

  return (
    <>
      {hiddenSuggestions &&
      hiddenSuggestions.length > 0 &&
      onAddCompanionSuggestion ? (
        <View
          testID="voice-hidden-suggestions"
          className="mb-2.5 rounded-2xl border border-amber-200/80 bg-amber-50/70 px-3 py-2 dark:border-amber-900/50 dark:bg-amber-950/30"
        >
          <Text
            className="mb-1.5 text-[11px] font-semibold text-amber-900 dark:text-amber-200"
            style={{ textAlign }}
          >
            {t("voice.quickAddCompanionTitle")}
          </Text>
          <View className="flex-row flex-wrap gap-1.5">
            {hiddenSuggestions.map((suggestion) => (
              <TouchableOpacity
                key={suggestion.id}
                testID={`voice-companion-chip-${suggestion.id}`}
                accessibilityRole="button"
                onPress={() => onAddCompanionSuggestion(suggestion)}
                className="rounded-xl border border-amber-300 bg-white px-2.5 py-1 dark:border-amber-800 dark:bg-zinc-900"
              >
                <Text className="text-xs font-semibold text-amber-900 dark:text-amber-200">
                  {t("voice.addCompanionChip", { label: t(suggestion.labelKey) })}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      ) : null}

      {!editingTranscript && onApplyFollowUp && itemsCount > 0 ? (
        <View className="mb-2.5 flex-row items-center gap-2">
          <TextInput
            testID="voice-followup-input"
            value={followUpText}
            onChangeText={setFollowUpText}
            onSubmitEditing={() => {
              void handleFollowUpSubmit();
            }}
            placeholder={t("voice.followUpPlaceholder")}
            placeholderTextColor="#94a3b8"
            returnKeyType="done"
            className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
            style={{ textAlign }}
          />
          <TouchableOpacity
            testID="voice-followup-apply-btn"
            accessibilityRole="button"
            disabled={!followUpText.trim() || applyingFollowUp}
            onPress={() => {
              void handleFollowUpSubmit();
            }}
            className={`rounded-xl px-3 py-2 ${
              followUpText.trim() && !applyingFollowUp
                ? "bg-emerald-600"
                : "bg-slate-200 dark:bg-zinc-800"
            }`}
          >
            <Text
              className={`text-xs font-bold ${
                followUpText.trim() && !applyingFollowUp
                  ? "text-white"
                  : "text-slate-400 dark:text-zinc-500"
              }`}
            >
              {t("voice.followUpApply")}
            </Text>
          </TouchableOpacity>
        </View>
      ) : null}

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
    </>
  );
};
