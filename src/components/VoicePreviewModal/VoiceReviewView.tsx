import React, { useState } from "react";
import { ScrollView, Text, TextInput, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { ConsumedAtChip } from "@/src/components/ConsumedAtChip";
import {
  getMealTimeMeta,
  type FoodMealTime,
} from "@/src/screens/addMeal/selectionUtils";
import type { FoodMeasurement } from "@/src/utils/voiceMatcher";
import type {
  VoiceHiddenCalorieSuggestion,
  VoiceParsedAlternative,
  VoiceParsedItem,
} from "@/src/utils/voiceMealParser";
import type { VoiceTotals } from "./voicePreviewModel";
import { useVoiceTriageState } from "./useVoiceTriageState";
import { getVoiceMealSlotsSummary } from "./voiceTriageModel";
import { VoiceReviewItemCard } from "./VoiceReviewItemCard";
import { VoiceTranscriptEditor } from "./VoiceTranscriptEditor";
import { VoiceUnsavedGuardBanner } from "./VoiceUnsavedGuardBanner";

const VOICE_SELECTABLE_MEAL_SLOTS: readonly FoodMealTime[] = [
  "breakfast",
  "lunch",
  "dinner",
  "snack",
  "pre_workout",
  "post_workout",
  "drink",
];

export const VoiceReviewView = ({
  reviewSessionKey,
  spokenText,
  targetMealLabel,
  selectedMealTime,
  detectedMealTimes,
  detectedTimeLabel,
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
  hiddenSuggestions,
  isRepeatMeal,
  textAlign,
  onSetEditingTranscript,
  onChangeMealTime,
  onChangeItemMealSlot,
  onManualSearch,
  onChangeDraft,
  onUndoDraft,
  onRedoDraft,
  onReparse,
  onRemoveItem,
  onUpdateQuantity,
  onSwitchPortion,
  onSelectAlternative,
  onAddCompanionSuggestion,
  onApplyFollowUp,
  onCancel,
  onConfirmDiscard,
  onDismissDiscard,
  onConfirmSave,
}: {
  reviewSessionKey?: string;
  spokenText: string;
  targetMealLabel?: string;
  selectedMealTime?: FoodMealTime;
  detectedMealTimes?: readonly string[];
  detectedTimeLabel?: string;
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
  hiddenSuggestions?: VoiceHiddenCalorieSuggestion[];
  isRepeatMeal?: boolean;
  textAlign: "left" | "right";
  onSetEditingTranscript?: (editing: boolean) => void;
  onChangeMealTime?: (mealTime: FoodMealTime) => void;
  onChangeItemMealSlot?: (index: number, mealSlot: FoodMealTime) => void;
  onManualSearch?: () => void;
  onChangeDraft: (text: string) => void;
  onUndoDraft: () => void;
  onRedoDraft: () => void;
  onReparse: () => void;
  onRemoveItem: (index: number) => void;
  onUpdateQuantity: (index: number, quantity: number) => void;
  onSwitchPortion?: (index: number, measurement: FoodMeasurement) => void;
  onSelectAlternative: (index: number, alt: VoiceParsedAlternative) => void;
  onAddCompanionSuggestion?: (suggestion: VoiceHiddenCalorieSuggestion) => void;
  onApplyFollowUp?: (commandText: string) => Promise<boolean> | boolean;
  onCancel: () => void;
  onConfirmDiscard: () => void;
  onDismissDiscard: () => void;
  onConfirmSave: () => void;
}) => {
  const { t } = useTranslation();
  const [followUpText, setFollowUpText] = useState("");
  const [applyingFollowUp, setApplyingFollowUp] = useState(false);

  const triage = useVoiceTriageState({
    sessionKey: reviewSessionKey ?? `${spokenText}::${items.length}`,
    items,
  });

  const activeMealSlots = getVoiceMealSlotsSummary(
    items,
    selectedMealTime,
    detectedMealTimes,
  );
  const hasMultipleMeals = activeMealSlots.length > 1;
  const resolveSlotDisplay = (slot: string): string =>
    VOICE_SELECTABLE_MEAL_SLOTS.includes(slot as FoodMealTime)
      ? t(getMealTimeMeta(slot as FoodMealTime).shortNameKey)
      : slot;

  const selectedSlotMeta = selectedMealTime
    ? getMealTimeMeta(selectedMealTime)
    : null;
  const resolvedHeaderMealLabel =
    targetMealLabel ??
    (hasMultipleMeals
      ? activeMealSlots.map(resolveSlotDisplay).join(t("voice.multiMealSeparator"))
      : selectedSlotMeta
        ? t(selectedSlotMeta.shortNameKey)
        : undefined);

  const headerMealAndTimeText = resolvedHeaderMealLabel
    ? detectedTimeLabel
      ? `${t("home.addMeal.ADDING_TO_MEAL", {
          meal: resolvedHeaderMealLabel,
        })}${t("voice.multiMealSeparator")}${detectedTimeLabel}`
      : t("home.addMeal.ADDING_TO_MEAL", {
          meal: resolvedHeaderMealLabel,
        })
    : undefined;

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
    <View testID="voice-state-review-cards" className="max-h-full">
      <View className="flex-row items-center justify-between pb-2">
        <View className="min-w-0 flex-1 pe-2">
          <Text
            className="text-lg font-bold text-slate-900 dark:text-zinc-100"
            style={{ textAlign }}
          >
            {t("voice.analysisTitle")}
          </Text>
          {headerMealAndTimeText ? (
            <Text
              testID="voice-target-meal-label"
              className="mt-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400"
              style={{ textAlign }}
            >
              {headerMealAndTimeText}
            </Text>
          ) : detectedTimeLabel ? (
            <Text
              testID="voice-detected-time-label"
              className="mt-0.5 text-xs font-semibold text-sky-700 dark:text-sky-400"
              style={{ textAlign }}
            >
              {detectedTimeLabel}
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

      {onChangeMealTime && !targetMealLabel ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          className="mb-2.5 shrink-0"
          style={{ flexGrow: 0, flexShrink: 0 }}
          contentContainerStyle={{ gap: 6, alignItems: "center", paddingVertical: 2 }}
        >
          {VOICE_SELECTABLE_MEAL_SLOTS.map((slot) => {
            const meta = getMealTimeMeta(slot);
            const isSelected = selectedMealTime === slot;
            return (
              <TouchableOpacity
                key={slot}
                testID={`voice-meal-slot-${slot}`}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                onPress={() => onChangeMealTime(slot)}
                className={`flex-row items-center gap-1 rounded-xl border px-2.5 py-1 ${
                  isSelected
                    ? "border-emerald-600 bg-emerald-600"
                    : "border-slate-200 bg-slate-50 dark:border-zinc-700 dark:bg-zinc-800"
                }`}
              >
                <Ionicons
                  name={meta.iconName}
                  size={13}
                  color={isSelected ? "#ffffff" : meta.accentColor}
                />
                <Text
                  className={`text-xs font-semibold ${
                    isSelected
                      ? "text-white"
                      : "text-slate-700 dark:text-zinc-200"
                  }`}
                >
                  {t(meta.shortNameKey)}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      ) : null}

      {isRepeatMeal ? (
        <View
          testID="voice-repeat-hint"
          className="mb-2.5 rounded-xl bg-sky-50 px-3 py-1.5 dark:bg-sky-950/40"
        >
          <Text
            className="text-xs font-medium text-sky-800 dark:text-sky-200"
            style={{ textAlign }}
          >
            {t("voice.repeatLoadedHint")}
          </Text>
        </View>
      ) : null}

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

      {triage.rows.length > 0 && (triage.reviewCount > 0 || triage.confirmedCount > 0) ? (
        <View
          testID="voice-triage-summary"
          className="mb-2 flex-row items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-1.5 dark:bg-zinc-800/70"
        >
          <View className="min-w-0 flex-1">
            <Text
              className="text-xs font-bold text-slate-700 dark:text-zinc-200"
              style={{ textAlign }}
            >
              {triage.reviewCount > 0
                ? t("voice.needsReviewCount", { count: triage.reviewCount })
                : t("voice.confirmedCount", { count: triage.confirmedCount })}
            </Text>
            {triage.reviewCount > 0 && triage.rows.length > 1 ? (
              <Text
                className="text-[11px] text-slate-500 dark:text-zinc-400"
                style={{ textAlign }}
              >
                {t("voice.reviewPriorityHint")}
              </Text>
            ) : null}
          </View>
          {triage.reviewCount > 0 && triage.rows.length > 1 ? (
            <TouchableOpacity
              testID="voice-confirm-all-btn"
              accessibilityRole="button"
              onPress={triage.confirmAll}
              className="rounded-xl bg-emerald-600 px-2.5 py-1"
            >
              <Text className="text-[11px] font-bold text-white">
                {t("voice.confirmAll")}
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>
      ) : null}

      {items.length === 0 && !editingTranscript ? (
        <View
          testID="voice-empty-review-state"
          className="mb-3 items-center rounded-2xl border border-slate-200 bg-slate-50 px-4 py-5 dark:border-zinc-700 dark:bg-zinc-800/60"
        >
          <Ionicons name="search-outline" size={24} color="#64748b" />
          <Text className="mt-2 text-center text-sm font-bold text-slate-800 dark:text-zinc-100">
            {t("voice.emptyReviewTitle")}
          </Text>
          <Text className="mt-1 text-center text-xs text-slate-500 dark:text-zinc-400">
            {t("voice.emptyReviewMessage")}
          </Text>
          {onManualSearch ? (
            <TouchableOpacity
              testID="voice-empty-manual-search-btn"
              accessibilityRole="button"
              onPress={onManualSearch}
              className="mt-3 rounded-xl bg-emerald-600 px-4 py-2"
            >
              <Text className="text-xs font-bold text-white">
                {t("voice.manualSearchFallback")}
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>
      ) : (
        <ScrollView
          className="mb-2.5"
          style={{ maxHeight: 300, flexShrink: 1 }}
          showsVerticalScrollIndicator={false}
        >
          {triage.rows.map((row) => (
            <VoiceReviewItemCard
              key={row.key}
              item={row.item}
              idx={row.originalIndex}
              textAlign={textAlign}
              isExpanded={row.isExpanded}
              isConfirmed={row.isConfirmed}
              isPendingDemotion={row.isPendingDemotion}
              needsReview={row.needsReview}
              isLowConfidence={row.isLowConfidence}
              normalizedConfidence={row.normalizedConfidence}
              showMealChip={Boolean(
                onChangeItemMealSlot && (hasMultipleMeals || row.item.meal_slot),
              )}
              availableMealSlots={VOICE_SELECTABLE_MEAL_SLOTS}
              fallbackMealSlot={selectedMealTime}
              onChangeItemMealSlot={onChangeItemMealSlot}
              onManualSearch={onManualSearch}
              onToggleExpand={() => triage.toggleExpand(row.key)}
              onFocusItem={() => triage.focusItem(row.key)}
              onConfirmItem={() => triage.confirmItem(row.key)}
              onUnconfirmItem={() => triage.unconfirmItem(row.key)}
              onPickerOrEditActiveChange={(active) =>
                triage.setPickerOrEditActive(active ? row.key : null)
              }
              onRemoveItem={onRemoveItem}
              onUpdateQuantity={onUpdateQuantity}
              onSwitchPortion={onSwitchPortion}
              onSelectAlternative={onSelectAlternative}
            />
          ))}
        </ScrollView>
      )}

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

      {!editingTranscript && onApplyFollowUp && items.length > 0 ? (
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
          onPress={() => {
            triage.flushDemotions("save");
            onConfirmSave();
          }}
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
