import React from "react";
import { Text, TextInput, TouchableOpacity, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { VoiceHiddenCalorieSuggestion } from "@/src/utils/voiceMealParser";
import type { VoiceTotals } from "./voicePreviewModel";
import { isSaveDisabled } from "./voiceReviewFooterModel";

export const VoiceHiddenSuggestions = ({
  hiddenSuggestions,
  onAddCompanionSuggestion,
  textAlign,
}: {
  hiddenSuggestions: VoiceHiddenCalorieSuggestion[];
  onAddCompanionSuggestion: (suggestion: VoiceHiddenCalorieSuggestion) => void;
  textAlign: "left" | "right";
}) => {
  const { t } = useTranslation();
  return (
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
  );
};

export const VoiceFollowUpRow = ({
  textAlign,
  followUpText,
  setFollowUpText,
  followUpReady,
  handleFollowUpSubmit,
  applyingFollowUp,
}: {
  textAlign: "left" | "right";
  followUpText: string;
  setFollowUpText: (value: string) => void;
  followUpReady: boolean;
  handleFollowUpSubmit: () => Promise<void>;
  applyingFollowUp: boolean;
}) => {
  const { t } = useTranslation();
  return (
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
        disabled={!followUpReady}
        onPress={() => {
          void handleFollowUpSubmit();
        }}
        className={`rounded-xl px-3 py-2 ${
          followUpReady ? "bg-emerald-600" : "bg-slate-200 dark:bg-zinc-800"
        }`}
      >
        <Text
          className={`text-xs font-bold ${
            followUpReady
              ? "text-white"
              : "text-slate-400 dark:text-zinc-500"
          }`}
        >
          {t("voice.followUpApply")}
        </Text>
      </TouchableOpacity>
    </View>
  );
};

export const VoiceReviewTotals = ({ totals }: { totals: VoiceTotals }) => {
  const { t } = useTranslation();
  return (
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
  );
};

export const VoiceReviewActionButtons = ({
  isSaving,
  matchedCount,
  onCancel,
  onConfirmSave,
}: {
  isSaving: boolean;
  matchedCount: number;
  onCancel: () => void;
  onConfirmSave: () => void;
}) => {
  const { t } = useTranslation();
  const saveDisabled = isSaveDisabled(isSaving, matchedCount);
  return (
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
        disabled={saveDisabled}
        className={`flex-1 items-center rounded-2xl py-3 ${
          saveDisabled ? "bg-emerald-600/50" : "bg-emerald-600"
        }`}
      >
        <Text className="font-bold text-white">
          {isSaving ? t("voice.saving") : t("voice.saveCount", { count: matchedCount })}
        </Text>
      </TouchableOpacity>
    </View>
  );
};
