import React, { useMemo, useState } from "react";
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { useColorScheme } from "nativewind";

import { ConsumedAtChip } from "@/src/components/ConsumedAtChip";
import { localizeFoodDisplayName } from "@/src/utils/usdaDatabase";
import {
  VOICE_PREVIEW_DURATION_MS,
  VoiceMealUnit,
  VoiceParsedAlternative,
  VoiceParsedItem,
  VoiceParseResult,
  computeVoiceItemMultiplier,
} from "@/src/utils/voiceMealParser";
import type {
  VoiceErrorKind,
  VoiceFlowState,
} from "@/src/hooks/useVoiceFoodInput";

interface VoicePreviewModalProps {
  visible: boolean;
  flowState: VoiceFlowState;
  spokenText: string;
  parseResult: VoiceParseResult | null;
  items: VoiceParsedItem[];
  errorKind?: VoiceErrorKind | null;
  errorMessage?: string;
  isSaving?: boolean;
  editingTranscript?: boolean;
  targetMealLabel?: string;
  onSetEditingTranscript?: (editing: boolean) => void;
  onStopListening: () => void;
  onSkipPreview: (openEditor?: boolean) => void;
  onCancel: () => void;
  onRetry: () => void;
  onManualSearch: () => void;
  onReparseTranscript: (text: string) => void;
  onUpdateQuantity: (index: number, quantity: number) => void;
  onSelectAlternative: (
    index: number,
    alternative: VoiceParsedAlternative,
  ) => void;
  onRemoveItem: (index: number) => void;
  onConfirmSave: () => void;
}

const formatNumber = (val: number): string =>
  Number.isInteger(val) ? String(val) : String(Math.round(val * 10) / 10);

export const VoicePreviewModal: React.FC<VoicePreviewModalProps> = ({
  visible,
  flowState,
  spokenText,
  parseResult,
  items,
  errorKind,
  errorMessage,
  isSaving = false,
  editingTranscript = false,
  targetMealLabel,
  onSetEditingTranscript,
  onStopListening,
  onSkipPreview,
  onCancel,
  onRetry,
  onManualSearch,
  onReparseTranscript,
  onUpdateQuantity,
  onSelectAlternative,
  onRemoveItem,
  onConfirmSave,
}) => {
  const { t, i18n } = useTranslation();
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const isRTL = i18n.dir() === "rtl";

  const draftSyncKey = `${spokenText}::${editingTranscript ? "1" : "0"}`;
  const [prevDraftSyncKey, setPrevDraftSyncKey] = useState(draftSyncKey);
  const [draftTranscript, setDraftTranscript] = useState(spokenText);

  if (draftSyncKey !== prevDraftSyncKey) {
    setPrevDraftSyncKey(draftSyncKey);
    setDraftTranscript(spokenText);
  }

  const unitLabel = (unit: VoiceMealUnit): string =>
    t(`voice.units.${unit}`, { defaultValue: unit });

  const formatChipLabel = (qty: number, unit: VoiceMealUnit): string => {
    if (unit === "gram") {
      return `${formatNumber(qty)}${unitLabel(unit)}`;
    }
    return formatNumber(qty);
  };

  const matchedCount = useMemo(
    () => items.filter((item) => Boolean(item.matched_meal_id && item.matched_food)).length,
    [items],
  );

  const totals = useMemo(() => {
    return items.reduce(
      (acc, item) => {
        if (!item.matched_meal_id || !item.matched_food) return acc;
        const mult = computeVoiceItemMultiplier(item);
        return {
          calories: acc.calories + item.matched_food.calories * mult,
          protein: acc.protein + item.matched_food.protein * mult,
          carbs: acc.carbs + item.matched_food.carbs * mult,
          fat: acc.fat + item.matched_food.fat * mult,
        };
      },
      { calories: 0, protein: 0, carbs: 0, fat: 0 },
    );
  }, [items]);

  const unmatchedSegments = parseResult?.unmatched_segments ?? [];
  const allAlternatives = useMemo(() => {
    const seen = new Set<string>();
    const list: { itemIndex: number; alt: VoiceParsedAlternative }[] = [];
    items.forEach((item, idx) => {
      if (item.matched_meal_id) return;
      for (const alt of item.alternatives) {
        if (seen.has(alt.id)) continue;
        seen.add(alt.id);
        list.push({ itemIndex: idx, alt });
      }
    });
    return list;
  }, [items]);

  const textAlign = isRTL ? "right" : "left";
  const dirStyle = { direction: (isRTL ? "rtl" : "ltr") as "rtl" | "ltr" };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onCancel}
    >
      <View
        className="flex-1 items-center justify-center bg-black/55 px-4 py-6"
        style={dirStyle}
      >
        <View
          testID="voice-preview-modal"
          className="w-full max-w-[440px] rounded-3xl border border-slate-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900"
          style={{
            maxHeight: "88%",
            ...Platform.select({
              web: { boxShadow: "0 20px 50px rgba(0, 0, 0, 0.25)" },
              default: { elevation: 12 },
            }),
          }}
        >
          {/* STATE: LISTENING */}
          {flowState === "listening" ? (
            <View testID="voice-state-listening" className="items-center py-2">
              <View className="mb-3 h-16 w-16 items-center justify-center rounded-full bg-red-100 dark:bg-red-950/60">
                <Ionicons name="mic" size={32} color="#dc2626" />
              </View>
              <Text className="text-lg font-bold text-slate-900 dark:text-zinc-100">
                {t("voice.listening")}
              </Text>
              {targetMealLabel ? (
                <Text
                  testID="voice-listening-target-meal-label"
                  className="mt-0.5 text-center text-xs font-semibold text-emerald-700 dark:text-emerald-400"
                >
                  {t("home.addMeal.ADDING_TO_MEAL", { meal: targetMealLabel })}
                </Text>
              ) : null}
              <Text className="mt-1 text-center text-xs text-slate-500 dark:text-zinc-400">
                {t("voice.listeningHint")}
              </Text>

              {spokenText ? (
                <View className="mt-4 w-full rounded-2xl bg-slate-100 px-3.5 py-2.5 dark:bg-zinc-800">
                  <Text
                    className="text-sm font-medium text-slate-800 dark:text-zinc-100"
                    style={{ textAlign }}
                  >
                    {spokenText}
                  </Text>
                </View>
              ) : null}

              <View className="mt-5 w-full flex-row gap-2.5">
                <TouchableOpacity
                  testID="voice-cancel-btn"
                  onPress={onCancel}
                  className="flex-1 items-center rounded-2xl bg-slate-100 py-3 dark:bg-zinc-800"
                >
                  <Text className="font-semibold text-slate-700 dark:text-zinc-200">
                    {t("voice.cancel")}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  testID="voice-stop-btn"
                  onPress={onStopListening}
                  className="flex-1 items-center rounded-2xl bg-red-600 py-3"
                >
                  <Text className="font-semibold text-white">
                    {t("voice.stopListening")}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : null}

          {/* STATE: TRANSCRIPT PREVIEW (1000ms) */}
          {flowState === "transcript_preview" ? (
            <Pressable
              testID="voice-state-transcript-preview"
              onPress={() => onSkipPreview(false)}
              className="py-1"
            >
              <View className="flex-row items-center justify-between gap-2">
                <View className="min-w-0 flex-1 flex-row items-center gap-2">
                  <View className="h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-100 dark:bg-blue-950/70">
                    <Ionicons
                      name="chatbubble-ellipses-outline"
                      size={18}
                      color={isDark ? "#60a5fa" : "#2563eb"}
                    />
                  </View>
                  <View className="min-w-0 flex-1">
                    <Text
                      className="text-base font-bold text-slate-900 dark:text-zinc-100"
                      style={{ textAlign }}
                    >
                      {t("voice.previewTitle")}
                    </Text>
                    {targetMealLabel ? (
                      <Text
                        testID="voice-preview-target-meal-label"
                        className="text-xs font-semibold text-emerald-700 dark:text-emerald-400"
                        style={{ textAlign }}
                      >
                        {t("home.addMeal.ADDING_TO_MEAL", { meal: targetMealLabel })}
                      </Text>
                    ) : null}
                  </View>
                </View>
                <Text className="shrink-0 text-xs font-medium text-blue-600 dark:text-blue-400">
                  {t("voice.previewDuration", { ms: VOICE_PREVIEW_DURATION_MS })}
                </Text>
              </View>

              <View className="mt-3 rounded-2xl border border-blue-200 bg-blue-50/80 px-4 py-3.5 dark:border-blue-900/70 dark:bg-blue-950/40">
                <Text
                  testID="voice-preview-transcript"
                  className="text-base font-semibold text-slate-900 dark:text-zinc-100"
                  style={{ textAlign }}
                >
                  {spokenText}
                </Text>
              </View>

              <Text className="mt-2.5 text-center text-xs text-slate-500 dark:text-zinc-400">
                {t("voice.previewHint")}
              </Text>

              <View className="mt-4 flex-row gap-2">
                <TouchableOpacity
                  testID="voice-preview-cancel-btn"
                  onPress={onCancel}
                  className="flex-1 items-center rounded-2xl bg-slate-100 py-2.5 dark:bg-zinc-800"
                >
                  <Text className="text-sm font-semibold text-slate-700 dark:text-zinc-200">
                    {t("voice.cancel")}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  testID="voice-preview-edit-btn"
                  onPress={() => onSkipPreview(true)}
                  className="flex-1 items-center rounded-2xl bg-blue-50 py-2.5 dark:bg-blue-950/70"
                >
                  <Text className="text-sm font-semibold text-blue-700 dark:text-blue-300">
                    {t("voice.edit")}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  testID="voice-preview-skip-btn"
                  onPress={() => onSkipPreview(false)}
                  className="flex-1 items-center rounded-2xl bg-emerald-600 py-2.5"
                >
                  <Text className="text-sm font-semibold text-white">
                    {t("voice.skip")}
                  </Text>
                </TouchableOpacity>
              </View>
            </Pressable>
          ) : null}

          {/* STATE: REVIEW CARDS */}
          {flowState === "review_cards" ? (
            <View testID="voice-state-review-cards" className="max-h-full">
              <View className="flex-row items-center justify-between pb-2">
                <View className="min-w-0 flex-1 pe-2">
                  <Text className="text-lg font-bold text-slate-900 dark:text-zinc-100" style={{ textAlign }}>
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

              {/* Transcript display or editable box */}
              {editingTranscript ? (
                <View className="mb-3 rounded-2xl border border-blue-200 bg-blue-50/50 p-2.5 dark:border-blue-900 dark:bg-zinc-800">
                  <Text className="mb-1 text-xs font-semibold text-slate-600 dark:text-zinc-300" style={{ textAlign }}>
                    {t("voice.editTranscriptLabel")}
                  </Text>
                  <TextInput
                    testID="voice-edit-transcript-input"
                    value={draftTranscript}
                    onChangeText={setDraftTranscript}
                    multiline
                    className="min-h-[44px] rounded-xl bg-white px-3 py-2 text-sm text-slate-900 dark:bg-zinc-900 dark:text-zinc-100"
                    style={{ textAlign }}
                  />
                  <TouchableOpacity
                    testID="voice-reparse-btn"
                    onPress={() => onReparseTranscript(draftTranscript)}
                    className="mt-2 items-center rounded-xl bg-blue-600 py-2"
                  >
                    <Text className="text-xs font-bold text-white">
                      {t("voice.reparseAction")}
                    </Text>
                  </TouchableOpacity>
                </View>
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

              <ScrollView
                className="mb-3"
                style={{ maxHeight: 340 }}
                showsVerticalScrollIndicator={false}
              >
                {items.map((item, idx) => {
                  const matchedFood = item.matched_food ?? null;
                  const mult = computeVoiceItemMultiplier(item);
                  const showVerify = Boolean(
                    item.is_default_quantity ||
                      item.was_self_corrected ||
                      item.needs_verification ||
                      item.confidence < 0.8,
                  );

                  const verifyHint = item.was_self_corrected
                    ? t("voice.correctedHint")
                    : item.is_default_quantity
                      ? t("voice.defaultQtyHint")
                      : t("voice.lowConfidenceHint");

                  if (!item.matched_meal_id || !matchedFood) {
                    return (
                      <View
                        key={`unmatched-${idx}-${item.raw_name}`}
                        testID={`voice-unmatched-card-${idx}`}
                        className="mb-2.5 rounded-2xl border border-amber-200 bg-amber-50/70 p-3 dark:border-amber-900/60 dark:bg-amber-950/30"
                      >
                        <View className="flex-row items-center justify-between">
                          <Text className="flex-1 text-sm font-bold text-amber-900 dark:text-amber-200" style={{ textAlign }}>
                            {t("voice.unmatchedItem", {
                              title: t("voice.unmatchedTitle"),
                              name: item.raw_name,
                            })}
                          </Text>
                          <TouchableOpacity
                            onPress={() => onRemoveItem(idx)}
                            accessibilityLabel={t("voice.removeItem")}
                            className="p-1"
                          >
                            <Ionicons name="close-circle" size={18} color="#d97706" />
                          </TouchableOpacity>
                        </View>

                        {item.alternatives.length > 0 ? (
                          <View className="mt-2">
                            <Text className="mb-1.5 text-xs font-medium text-amber-800 dark:text-amber-300" style={{ textAlign }}>
                              {t("voice.alternativesTitle")}
                            </Text>
                            <View className="flex-row flex-wrap gap-1.5">
                              {item.alternatives.map((alt) => (
                                <TouchableOpacity
                                  key={alt.id}
                                  testID={`voice-alt-${idx}-${alt.id}`}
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

                  const displayName = localizeFoodDisplayName(
                    matchedFood,
                    i18n.language,
                  );
                  const kcal = Math.round(matchedFood.calories * mult);
                  const protein = Math.round(matchedFood.protein * mult * 10) / 10;
                  const carbs = Math.round(matchedFood.carbs * mult * 10) / 10;
                  const fat = Math.round(matchedFood.fat * mult * 10) / 10;

                  return (
                    <View
                      key={`${item.matched_meal_id}-${idx}`}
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
                              className="text-xs font-bold text-emerald-700 dark:text-emerald-300"
                            >
                              {formatNumber(item.quantity)} {unitLabel(item.unit)}
                            </Text>
                          </View>
                          <TouchableOpacity
                            testID={`voice-remove-item-${idx}`}
                            onPress={() => onRemoveItem(idx)}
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

                      {/* Live macros for this meal card */}
                      <View className="mt-2 flex-row flex-wrap items-center justify-between gap-x-2 gap-y-0.5 rounded-xl bg-white/80 px-2.5 py-1.5 dark:bg-zinc-900/60">
                        <Text className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
                          {kcal} {t("voice.calories")}
                        </Text>
                        <Text className="text-[11px] font-medium text-slate-600 dark:text-zinc-300">
                          {t("voice.totalsSummary", {
                            calories: kcal,
                            protein,
                            carbs,
                            fat,
                          })
                            .split(" · ")
                            .slice(1)
                            .join(" · ")}
                        </Text>
                      </View>

                      {/* Per-meal quick quantity chips */}
                      <View className="mt-2.5 flex-row flex-wrap gap-1.5">
                        {item.quick_options.map((chipQty) => {
                          const isSelected =
                            Math.abs(item.quantity - chipQty) < 0.001;
                          return (
                            <TouchableOpacity
                              key={`${idx}-chip-${chipQty}`}
                              testID={`voice-qty-chip-${idx}-${chipQty}`}
                              onPress={() => onUpdateQuantity(idx, chipQty)}
                              className={`rounded-xl px-3 py-1.5 ${
                                isSelected
                                  ? "bg-emerald-600"
                                  : "border border-slate-200 bg-white dark:border-zinc-700 dark:bg-zinc-900"
                              }`}
                            >
                              <Text
                                className={`text-xs font-bold ${
                                  isSelected
                                    ? "text-white"
                                    : "text-slate-700 dark:text-zinc-200"
                                }`}
                              >
                                {formatChipLabel(chipQty, item.unit)}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    </View>
                  );
                })}
              </ScrollView>

              {/* Total nutrition bar */}
              {matchedCount > 0 ? (
                <View
                  testID="voice-review-totals"
                  className="mb-3 flex-row items-center justify-between rounded-2xl bg-slate-100 px-3.5 py-2.5 dark:bg-zinc-800"
                >
                  <Text className="text-xs font-bold text-slate-700 dark:text-zinc-200">
                    {t("voice.totalLabel")}
                  </Text>
                  <Text className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                    {t("voice.totalsSummary", {
                      calories: Math.round(totals.calories),
                      protein: Math.round(totals.protein),
                      carbs: Math.round(totals.carbs),
                      fat: Math.round(totals.fat),
                    })}
                  </Text>
                </View>
              ) : null}

              {/* Actions */}
              <View className="flex-row gap-2.5">
                <TouchableOpacity
                  testID="voice-review-cancel-btn"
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
          ) : null}

          {/* STATE: ERROR FALLBACK */}
          {flowState === "error_fallback" ? (
            <View testID="voice-state-error-fallback" className="items-center py-1">
              <View className="mb-3 h-14 w-14 items-center justify-center rounded-full bg-amber-100 dark:bg-amber-950/60">
                <Ionicons
                  name={
                    errorKind === "no_matches"
                      ? "search-outline"
                      : "alert-circle-outline"
                  }
                  size={28}
                  color="#d97706"
                />
              </View>
              <Text className="text-center text-base font-bold text-slate-900 dark:text-zinc-100">
                {errorKind === "no_matches"
                  ? t("voice.unmatchedTitle")
                  : errorKind === "permission_denied"
                    ? t("voice.permissionTitle")
                    : t("voice.errorTitle")}
              </Text>
              <Text className="mt-1.5 text-center text-sm text-slate-600 dark:text-zinc-300">
                {errorMessage || t("voice.noMatchesMessage")}
              </Text>

              {spokenText ? (
                <View className="mt-3 w-full rounded-2xl bg-slate-100 px-3.5 py-2.5 dark:bg-zinc-800">
                  <Text
                    testID="voice-error-transcript"
                    className="text-sm font-medium text-slate-800 dark:text-zinc-100"
                    style={{ textAlign }}
                  >
                    {spokenText}
                  </Text>
                </View>
              ) : null}

              {unmatchedSegments.length > 0 ? (
                <View className="mt-2.5 w-full flex-row flex-wrap gap-1.5">
                  {unmatchedSegments.map((seg, i) => (
                    <View
                      key={`${seg}-${i}`}
                      className="rounded-xl bg-amber-100 px-2.5 py-1 dark:bg-amber-900/50"
                    >
                      <Text className="text-xs font-medium text-amber-800 dark:text-amber-200">
                        {seg}
                      </Text>
                    </View>
                  ))}
                </View>
              ) : null}

              {allAlternatives.length > 0 ? (
                <View className="mt-3 w-full">
                  <Text className="mb-1.5 text-xs font-semibold text-slate-600 dark:text-zinc-300" style={{ textAlign }}>
                    {t("voice.alternativesTitle")}
                  </Text>
                  <View className="flex-row flex-wrap gap-1.5">
                    {allAlternatives.map(({ itemIndex, alt }) => (
                      <TouchableOpacity
                        key={alt.id}
                        onPress={() => {
                          onSelectAlternative(itemIndex, alt);
                          onSkipPreview(false);
                        }}
                        className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 dark:border-zinc-700 dark:bg-zinc-800"
                      >
                        <Text className="text-xs font-semibold text-slate-800 dark:text-zinc-100">
                          {localizeFoodDisplayName(alt, i18n.language)}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
              ) : null}

              <View className="mt-5 w-full gap-2">
                <View className="flex-row gap-2">
                  <TouchableOpacity
                    testID="voice-retry-btn"
                    onPress={onRetry}
                    className="flex-1 flex-row items-center justify-center gap-1.5 rounded-2xl bg-blue-600 py-3"
                  >
                    <Ionicons name="refresh" size={16} color="#fff" />
                    <Text className="text-sm font-bold text-white">
                      {t("voice.retry")}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    testID="voice-manual-search-btn"
                    onPress={onManualSearch}
                    className="flex-1 flex-row items-center justify-center gap-1.5 rounded-2xl bg-emerald-600 py-3"
                  >
                    <Ionicons name="search" size={16} color="#fff" />
                    <Text className="text-sm font-bold text-white">
                      {t("voice.manualSelect")}
                    </Text>
                  </TouchableOpacity>
                </View>
                <TouchableOpacity
                  testID="voice-error-cancel-btn"
                  onPress={onCancel}
                  className="items-center rounded-2xl bg-slate-100 py-2.5 dark:bg-zinc-800"
                >
                  <Text className="text-sm font-semibold text-slate-700 dark:text-zinc-200">
                    {t("voice.cancel")}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : null}
        </View>
      </View>
    </Modal>
  );
};