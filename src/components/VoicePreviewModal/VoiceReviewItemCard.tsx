import React, { useMemo } from "react";
import { Platform, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { localizeFoodDisplayName } from "@/src/utils/usdaDatabase";
import type { FoodMeasurement } from "@/src/utils/voiceMatcher";
import {
  VoiceMealUnit,
  VoiceParsedAlternative,
  VoiceParsedItem,
  computeVoiceItemMultiplier,
  mapMeasurementTypeToVoiceUnit,
} from "@/src/utils/voiceMealParser";
import {
  formatVoiceChipLabel,
  formatVoiceNumber,
  shouldShowVerifyBadge,
} from "./voicePreviewModel";
import {
  VOICE_LOW_CONFIDENCE_THRESHOLD,
  normalizeVoiceConfidence,
} from "./voiceTriageModel";

const resolvePortionCueKey = (
  item: VoiceParsedItem,
  showVerify: boolean,
): string | null => {
  if (item.unit === "cup") return "voice.portionCues.cup";
  if (item.unit === "tablespoon") return "voice.portionCues.tablespoon";
  if (item.unit === "slice") return "voice.portionCues.slice";
  if (item.unit === "plate") return "voice.portionCues.plate";
  if (item.unit === "bowl") return "voice.portionCues.bowl";
  if (showVerify && item.is_default_quantity) return "voice.portionCues.defaultSize";
  return null;
};

export interface VoiceReviewItemCardProps {
  item: VoiceParsedItem;
  idx: number;
  textAlign: "left" | "right";
  isExpanded?: boolean;
  isConfirmed?: boolean;
  isPendingDemotion?: boolean;
  needsReview?: boolean;
  isLowConfidence?: boolean;
  normalizedConfidence?: number;
  onToggleExpand?: () => void;
  onFocusItem?: () => void;
  onConfirmItem?: () => void;
  onUnconfirmItem?: () => void;
  onPickerOrEditActiveChange?: (active: boolean) => void;
  onRemoveItem: (index: number) => void;
  onUpdateQuantity: (index: number, quantity: number) => void;
  onSwitchPortion?: (index: number, measurement: FoodMeasurement) => void;
  onSelectAlternative: (index: number, alt: VoiceParsedAlternative) => void;
}

export const VoiceReviewItemCard = ({
  item,
  idx,
  textAlign,
  isExpanded = true,
  isConfirmed = false,
  isPendingDemotion = false,
  needsReview: needsReviewProp,
  isLowConfidence: isLowConfidenceProp,
  normalizedConfidence: normalizedConfidenceProp,
  onToggleExpand,
  onFocusItem,
  onConfirmItem,
  onUnconfirmItem,
  onRemoveItem,
  onUpdateQuantity,
  onSwitchPortion,
  onSelectAlternative,
}: VoiceReviewItemCardProps) => {
  const { t, i18n } = useTranslation();
  const isRTL = i18n.dir() === "rtl";
  const matchedFood = item.matched_food ?? null;
  const unitLabel = (unit: VoiceMealUnit): string => t(`voice.units.${unit}`);

  const normalizedConfidence =
    normalizedConfidenceProp ?? normalizeVoiceConfidence(item.confidence);
  const isLowConfidence =
    isLowConfidenceProp ??
    normalizedConfidence < VOICE_LOW_CONFIDENCE_THRESHOLD;
  const showVerify =
    needsReviewProp ?? (!isConfirmed && shouldShowVerifyBadge(item));
  const confidencePercent = Math.round(normalizedConfidence * 100);

  const portionOptions = useMemo<FoodMeasurement[]>(() => {
    const rawList = matchedFood?.measurements ?? [];
    if (rawList.length <= 1) return [];
    const seen = new Set<string>();
    const deduped: FoodMeasurement[] = [];
    for (const m of rawList) {
      if (!Number.isFinite(m.unit) || m.unit <= 0) continue;
      const mapped = mapMeasurementTypeToVoiceUnit(m.type);
      const key = `${mapped}:${Math.round(m.unit * 10)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      deduped.push(m);
      if (deduped.length >= 4) break;
    }
    if (
      item.matched_portion &&
      !deduped.some(
        (m) =>
          (m.id && item.matched_portion?.id && m.id === item.matched_portion.id) ||
          (m.type === item.matched_portion?.type &&
            Math.abs(m.unit - item.matched_portion.unit) < 0.01),
      )
    ) {
      deduped[deduped.length - 1] = item.matched_portion;
    }
    return deduped.length >= 2 ? deduped : [];
  }, [item.matched_portion, matchedFood]);

  const renderChevron = (color = "#64748b") => (
    <View
      testID={`voice-chevron-${idx}`}
      style={[
        { transform: [{ rotate: isExpanded ? "0deg" : "180deg" }] },
        Platform.OS === "web"
          ? ({ transitionProperty: "transform", transitionDuration: "180ms" } as never)
          : undefined,
      ]}
    >
      <Ionicons name="chevron-up" size={16} color={color} />
    </View>
  );

  if (!item.matched_meal_id || !matchedFood) {
    const unmatchedTitle = t("voice.unmatchedItem", {
      title: t("voice.unmatchedTitle"),
      name: item.raw_name,
    });
    const toggleLabel = t(
      isExpanded ? "voice.collapseItem" : "voice.expandItem",
      { name: item.raw_name },
    );

    return (
      <View
        testID={`voice-unmatched-card-${idx}`}
        className="mb-2.5 rounded-2xl border border-amber-200 bg-amber-50/70 p-3 dark:border-amber-900/60 dark:bg-amber-950/30"
      >
        <View className="flex-row items-center justify-between gap-2">
          <TouchableOpacity
            testID={`voice-item-toggle-${idx}`}
            accessibilityRole="button"
            accessibilityState={{ expanded: isExpanded }}
            accessibilityLabel={toggleLabel}
            accessibilityHint={t("voice.toggleDetailsHint")}
            disabled={!onToggleExpand}
            onPress={() => onToggleExpand?.()}
            className="min-w-0 flex-1 flex-row items-center justify-between gap-2"
          >
            <View className="min-w-0 flex-1">
              <View className="flex-row flex-wrap items-center gap-1.5">
                <Text
                  className="text-sm font-bold text-amber-900 dark:text-amber-200"
                  style={{ textAlign }}
                  numberOfLines={isExpanded ? undefined : 1}
                >
                  {isExpanded ? unmatchedTitle : item.raw_name}
                </Text>
                <View
                  testID={`voice-verify-badge-${idx}`}
                  className="rounded-lg bg-amber-200/80 px-2 py-0.5 dark:bg-amber-900/70"
                >
                  <Text className="text-[11px] font-bold text-amber-900 dark:text-amber-200">
                    {t("voice.unmatchedShort")}
                  </Text>
                </View>
                {isLowConfidence ? (
                  <View
                    testID={`voice-low-confidence-cue-${idx}`}
                    className="rounded-lg bg-amber-100 px-1.5 py-0.5 dark:bg-amber-900/60"
                  >
                    <Text className="text-[10px] font-semibold text-amber-800 dark:text-amber-200">
                      {t("voice.lowConfidenceCue", { percent: confidencePercent })}
                    </Text>
                  </View>
                ) : null}
              </View>
            </View>
            {onToggleExpand ? renderChevron("#b45309") : null}
          </TouchableOpacity>

          <TouchableOpacity
            testID={`voice-remove-item-${idx}`}
            onPress={() => onRemoveItem(idx)}
            accessibilityRole="button"
            accessibilityLabel={t("voice.removeItem")}
            className="p-1"
          >
            <Ionicons name="close-circle" size={18} color="#d97706" />
          </TouchableOpacity>
        </View>

        {isExpanded && item.alternatives.length > 0 ? (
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
                  onPress={() => {
                    onFocusItem?.();
                    onSelectAlternative(idx, alt);
                  }}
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
  const portionGrams =
    item.matched_portion && item.unit !== "gram"
      ? Math.round(item.matched_portion.unit * item.quantity)
      : null;
  const qtyLabel =
    portionGrams && portionGrams > 0
      ? `${formatVoiceNumber(item.quantity)} ${unitText} · ${portionGrams}${unitLabel("gram")}`
      : `${formatVoiceNumber(item.quantity)} ${unitText}`;
  const caloriesLabel = `${kcal} ${t("voice.calories")}`;
  const macrosSummaryLabel = t("voice.macrosSummary", { protein, carbs, fat });
  const portionCueKey = resolvePortionCueKey(item, showVerify);
  const toggleLabel = t(
    isExpanded ? "voice.collapseItem" : "voice.expandItem",
    { name: displayName },
  );

  const cardContainerClass =
    showVerify && !isConfirmed
      ? "mb-2.5 rounded-2xl border border-amber-200 bg-amber-50/40 p-3 dark:border-amber-900/50 dark:bg-amber-950/20"
      : "mb-2.5 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-3 dark:border-emerald-900/60 dark:bg-emerald-950/30";

  return (
    <View testID={`voice-meal-card-${idx}`} className={cardContainerClass}>
      <View className="flex-row items-center justify-between gap-2">
        <TouchableOpacity
          testID={`voice-item-toggle-${idx}`}
          accessibilityRole="button"
          accessibilityState={{ expanded: isExpanded }}
          accessibilityLabel={toggleLabel}
          accessibilityHint={t("voice.toggleDetailsHint")}
          disabled={!onToggleExpand}
          onPress={() => onToggleExpand?.()}
          className="min-w-0 flex-1"
        >
          <View className="flex-row items-center justify-between gap-2">
            <View className="min-w-0 flex-1 flex-row flex-wrap items-center gap-1.5">
              <Text
                className="text-sm font-bold text-slate-900 dark:text-zinc-100"
                style={{ textAlign }}
                numberOfLines={isExpanded ? undefined : 1}
              >
                {displayName}
              </Text>
              {isConfirmed || isPendingDemotion ? (
                <View
                  testID={`voice-confirmed-badge-${idx}`}
                  className="rounded-lg bg-emerald-100 px-2 py-0.5 dark:bg-emerald-900/60"
                >
                  <Text className="text-[11px] font-bold text-emerald-800 dark:text-emerald-200">
                    {t("voice.confirmedBadge")}
                  </Text>
                </View>
              ) : null}
              {!isConfirmed && isLowConfidence ? (
                <View
                  testID={`voice-low-confidence-cue-${idx}`}
                  className="rounded-lg bg-amber-100 px-2 py-0.5 dark:bg-amber-900/60"
                >
                  <Text className="text-[11px] font-bold text-amber-800 dark:text-amber-200">
                    {t("voice.lowConfidenceCue", { percent: confidencePercent })}
                  </Text>
                </View>
              ) : null}
              {!isConfirmed && showVerify ? (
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
              {onToggleExpand ? renderChevron() : null}
            </View>
          </View>

          {!isExpanded ? (
            <Text
              testID={`voice-compact-macros-${idx}`}
              style={{ fontVariant: ["tabular-nums"], textAlign }}
              className="mt-1 text-[11px] font-medium text-slate-600 dark:text-zinc-300"
              numberOfLines={1}
            >
              {t("voice.compactMacrosLine", {
                calories: caloriesLabel,
                macros: macrosSummaryLabel,
              })}
            </Text>
          ) : null}
        </TouchableOpacity>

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

      {isExpanded ? (
        <View testID={`voice-expanded-body-${idx}`}>
          {item.raw_name && item.raw_name !== displayName ? (
            <Text
              className="mt-1 text-[11px] text-slate-500 dark:text-zinc-400"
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
              {verifyHint}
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
              {caloriesLabel}
            </Text>
            <Text
              style={{ fontVariant: ["tabular-nums"] }}
              className="text-[11px] font-medium text-slate-600 dark:text-zinc-300"
            >
              {macrosSummaryLabel}
            </Text>
          </View>

          {portionCueKey ? (
            <Text
              testID={`voice-portion-cue-${idx}`}
              className="mt-1.5 text-[11px] text-slate-500 dark:text-zinc-400"
              style={{ textAlign }}
            >
              {t(portionCueKey)}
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

          <View className="mt-2.5 flex-row flex-wrap items-center justify-between gap-2">
            <View className="flex-row flex-wrap gap-1.5">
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
                      {formatVoiceChipLabel(chipQty, item.unit, unitText)}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {showVerify && !isConfirmed && onConfirmItem ? (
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
            ) : isConfirmed && onUnconfirmItem ? (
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
          </View>
        </View>
      ) : null}
    </View>
  );
};
