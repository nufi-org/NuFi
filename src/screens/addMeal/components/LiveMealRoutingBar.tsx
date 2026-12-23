import React, { useMemo, useState } from "react";
import {
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useColorScheme } from "nativewind";
import { useTranslation } from "react-i18next";
import type {
  LiveMealSnapshot,
  RoutedItemDecision,
  RoutingNotice,
  SlotBudgetSnapshot,
} from "@/src/utils/nutritionSystem";

interface LiveMealRoutingBarProps {
  snapshot: LiveMealSnapshot;
  activeSlotId: string;
  slotLabelResolver: (slotId: string) => string;
  routingDecision: RoutedItemDecision | null;
  canUndoDraft: boolean;
  dismissedNoticeIds: string[];
  selectedItemKey: string | null;
  hasLearnedPrefForSelectedItem: boolean;
  onSelectSlot: (slotId: string) => void;
  onUndoDraft: () => void;
  onDismissNotice: (noticeId: string) => void;
  onToggleOffDay: () => void;
  onToggleStrictNoOverflow: () => void;
  onUpdateSlotTarget: (slotId: string, nextTargetKcal: number) => void;
  onToggleLockSlot: (slotId: string) => void;
  onAbsorbDelta: (slotId: string, deltaKcal: number) => void;
  onResetDistribution: () => void;
  onResetItemPreference: (itemKey: string) => void;
  onResetAllPreferences: () => void;
}

const getReasonLabelKey = (
  decision: RoutedItemDecision | null,
): string => {
  if (!decision) return "home.addMeal.routing.REASON_SEQUENTIAL_LIVE_SCAN";
  switch (decision.routingSource) {
    case "manual_override":
      return "home.addMeal.routing.REASON_MANUAL_OVERRIDE";
    case "learned_preference":
      return "home.addMeal.routing.REASON_LEARNED_PREFERENCE";
    case "semantic_beverage":
      return "home.addMeal.routing.REASON_SEMANTIC_BEVERAGE";
    case "semantic_snack":
      return "home.addMeal.routing.REASON_SEMANTIC_SNACK";
    case "off_day_logged":
      return "home.addMeal.routing.REASON_OFF_DAY_ACTIVE";
    case "soft_fallback":
      return "home.addMeal.routing.REASON_SOFT_FALLBACK";
    default:
      return "home.addMeal.routing.REASON_SEQUENTIAL_LIVE_SCAN";
  }
};

export const LiveMealRoutingBar: React.FC<LiveMealRoutingBarProps> = ({
  snapshot,
  activeSlotId,
  slotLabelResolver,
  routingDecision,
  canUndoDraft,
  dismissedNoticeIds,
  selectedItemKey,
  hasLearnedPrefForSelectedItem,
  onSelectSlot,
  onUndoDraft,
  onDismissNotice,
  onToggleOffDay,
  onToggleStrictNoOverflow,
  onUpdateSlotTarget,
  onToggleLockSlot,
  onAbsorbDelta,
  onResetDistribution,
  onResetItemPreference,
  onResetAllPreferences,
}) => {
  const { t, i18n } = useTranslation();
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const isRTL = i18n.dir() === "rtl";

  const [panelOpen, setPanelOpen] = useState(false);
  const [editingSlotId, setEditingSlotId] = useState<string | null>(null);
  const [draftTargetText, setDraftTargetText] = useState("");

  const visibleNotices = useMemo(
    () =>
      snapshot.notices.filter(
        (n) => !dismissedNoticeIds.includes(n.id),
      ),
    [dismissedNoticeIds, snapshot.notices],
  );

  const primaryNotice: RoutingNotice | null = visibleNotices[0] ?? null;

  const formatNoticeText = (notice: RoutingNotice): string => {
    const slotLabel = notice.slotId ? slotLabelResolver(notice.slotId) : "";
    const suggestedLabel = notice.suggestedSlotId
      ? slotLabelResolver(notice.suggestedSlotId)
      : "";
    switch (notice.kind) {
      case "off_day_active":
        return t("home.addMeal.routing.NOTICE_OFF_DAY_ACTIVE");
      case "over_cap_learned_kept":
        return t("home.addMeal.routing.NOTICE_OVER_CAP_LEARNED_KEPT", {
          slot: slotLabel,
          count: notice.count ?? 1,
        });
      case "strict_overflow_rerouted":
        return t("home.addMeal.routing.NOTICE_STRICT_OVERFLOW_REROUTED", {
          slot: slotLabel,
          suggested: suggestedLabel,
        });
      case "all_slots_full_fallback":
        return t("home.addMeal.routing.NOTICE_ALL_SLOTS_FULL_FALLBACK", {
          slot: slotLabel,
        });
      case "follow_up_addon_hint":
        return t("home.addMeal.routing.NOTICE_FOLLOW_UP_ADDON_HINT", {
          suggested: suggestedLabel,
        });
      case "switch_cost_held":
        return t("home.addMeal.routing.NOTICE_SWITCH_COST_HELD", {
          slot: slotLabel,
        });
      case "anti_thrash_held":
        return t("home.addMeal.routing.NOTICE_ANTI_THRASH_HELD", {
          slot: slotLabel,
        });
      case "slot_missing_fallback":
        return t("home.addMeal.routing.NOTICE_SLOT_MISSING_FALLBACK");
      case "low_confidence_suggestion":
        return t("home.addMeal.routing.NOTICE_LOW_CONFIDENCE_SUGGESTION", {
          suggested: suggestedLabel,
        });
      case "locked_overflow_warning":
        return t("home.addMeal.routing.NOTICE_LOCKED_OVERFLOW_WARNING", {
          kcal: notice.deltaKcal ?? 0,
        });
      case "real_daily_overage":
        return t("home.addMeal.routing.NOTICE_REAL_DAILY_OVERAGE", {
          kcal: notice.deltaKcal ?? 0,
        });
      default:
        return t("home.addMeal.routing.NOTICE_OFF_DAY_ACTIVE");
    }
  };

  const trendLabel = useMemo(() => {
    const ws = snapshot.weeklySmoothing;
    if (ws.trendStatus === "multi_day_overage") {
      return t("home.addMeal.routing.TREND_MULTI_DAY_OVERAGE", {
        days: ws.overageStreakDays,
      });
    }
    if (ws.trendStatus === "mild_overage") {
      return t("home.addMeal.routing.TREND_MILD_OVERAGE");
    }
    return t("home.addMeal.routing.TREND_BALANCED");
  }, [snapshot.weeklySmoothing, t]);

  const reasonText = t("home.addMeal.routing.WHY_THIS_SLOT", {
    reason: t(getReasonLabelKey(routingDecision)),
  });

  const handleBeginEdit = (budget: SlotBudgetSnapshot) => {
    setEditingSlotId(budget.slotId);
    setDraftTargetText(String(budget.target));
  };

  const handleApplyEdit = (slotId: string) => {
    const parsed = Number(draftTargetText.trim());
    if (Number.isFinite(parsed) && parsed >= 0) {
      onUpdateSlotTarget(slotId, Math.round(parsed));
    }
    setEditingSlotId(null);
    setDraftTargetText("");
  };

  return (
    <View
      testID="live-meal-routing-bar"
      className="border-b border-slate-100 bg-white px-3 pb-2 pt-1 dark:border-zinc-900 dark:bg-black"
      style={{ direction: isRTL ? "rtl" : "ltr" }}
    >
      {/* One-tap live ordered destination slot selector */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{
          gap: 6,
          paddingVertical: 2,
          alignItems: "center",
        }}
      >
        {snapshot.slotBudgets.map((budget) => {
          const isActive = budget.slotId === activeSlotId;
          const label = slotLabelResolver(budget.slotId);
          return (
            <Pressable
              key={budget.slotId}
              testID={`routing-slot-chip-${budget.slotId}`}
              accessibilityRole="button"
              accessibilityState={{ selected: isActive }}
              accessibilityLabel={label}
              onPress={() => onSelectSlot(budget.slotId)}
              hitSlop={{ top: 8, bottom: 8, left: 2, right: 2 }}
              style={{ minHeight: 36 }}
              className={`flex-row items-center justify-center gap-1 rounded-full border px-3 py-1.5 ${
                isActive
                  ? "border-emerald-600 bg-emerald-600 dark:border-emerald-500 dark:bg-emerald-500"
                  : budget.isOverCap && !snapshot.offDayMode
                    ? "border-amber-300 bg-amber-50 dark:border-amber-700 dark:bg-amber-950/40"
                    : "border-slate-200 bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900"
              }`}
            >
              {budget.isLocked ? (
                <Ionicons
                  name="lock-closed"
                  size={11}
                  color={isActive ? "#FFFFFF" : isDark ? "#CBD5E1" : "#475569"}
                />
              ) : null}
              <Text
                numberOfLines={1}
                className={`text-[11px] font-semibold ${
                  isActive
                    ? "text-white"
                    : budget.isOverCap && !snapshot.offDayMode
                      ? "text-amber-800 dark:text-amber-200"
                      : "text-slate-700 dark:text-slate-200"
                }`}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* Reason chip + Undo + Targets toggle */}
      <View className="mt-1.5 flex-row flex-wrap items-center justify-between gap-1.5">
        <View className="min-w-0 shrink flex-row items-center gap-1.5">
          <View
            testID="routing-reason-chip"
            className="flex-row items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 dark:bg-zinc-800"
          >
            <Ionicons
              name="sparkles-outline"
              size={11}
              color={isDark ? "#94A3B8" : "#475569"}
            />
            <Text
              numberOfLines={1}
              className="text-[11px] font-medium text-slate-600 dark:text-slate-300"
            >
              {reasonText}
            </Text>
          </View>

          {canUndoDraft ? (
            <Pressable
              testID="routing-undo-btn"
              accessibilityRole="button"
              accessibilityLabel={t("home.addMeal.routing.UNDO_DRAFT")}
              onPress={onUndoDraft}
              hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
              style={{ minHeight: 36 }}
              className="flex-row items-center justify-center gap-1 rounded-full border border-slate-300 bg-white px-2.5 py-1 dark:border-zinc-600 dark:bg-zinc-900"
            >
              <Ionicons
                name="arrow-undo-outline"
                size={11}
                color={isDark ? "#E2E8F0" : "#334155"}
              />
              <Text className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                {t("home.addMeal.routing.UNDO_DRAFT")}
              </Text>
            </Pressable>
          ) : null}
        </View>

        <Pressable
          testID="routing-budgets-toggle-btn"
          accessibilityRole="button"
          accessibilityState={{ expanded: panelOpen }}
          onPress={() => setPanelOpen((prev) => !prev)}
          hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
          style={{ minHeight: 36 }}
          className="flex-row items-center justify-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 dark:border-zinc-700 dark:bg-zinc-900"
        >
          <Ionicons
            name="options-outline"
            size={12}
            color={isDark ? "#A7F3D0" : "#047857"}
          />
          <Text className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
            {t("home.addMeal.routing.BUDGETS_TOGGLE")}
          </Text>
        </Pressable>
      </View>

      {/* Non-blocking, coalesced, session-dismissible notice banner */}
      {primaryNotice ? (
        <View
          testID="routing-notice-banner"
          className={`mt-1.5 flex-row items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 ${
            primaryNotice.severity === "warning"
              ? "border-amber-200 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/40"
              : "border-sky-200 bg-sky-50 dark:border-sky-800 dark:bg-sky-950/40"
          }`}
        >
          <Text
            className={`flex-1 text-[11px] font-medium ${
              primaryNotice.severity === "warning"
                ? "text-amber-900 dark:text-amber-200"
                : "text-sky-900 dark:text-sky-200"
            }`}
            style={{ textAlign: isRTL ? "right" : "left" }}
          >
            {formatNoticeText(primaryNotice)}
          </Text>
          <Pressable
            testID="routing-notice-dismiss-btn"
            accessibilityRole="button"
            accessibilityLabel={t("home.addMeal.routing.DISMISS_NOTICE")}
            onPress={() => onDismissNotice(primaryNotice.id)}
            hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }}
            style={{ minHeight: 36, minWidth: 44 }}
            className="items-center justify-center rounded-md px-2 py-1"
          >
            <Text className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
              {t("home.addMeal.routing.DISMISS_NOTICE")}
            </Text>
          </Pressable>
        </View>
      ) : null}

      {/* Expandable per-slot budget, rebalance, Off-Day, read-only hydration & granular reset panel */}
      {panelOpen ? (
        <View
          testID="routing-budgets-panel"
          className="mt-2 gap-2 rounded-2xl border border-slate-200 bg-slate-50/80 p-2.5 dark:border-zinc-800 dark:bg-zinc-900/90"
        >
          {/* Mode switches */}
          <View className="flex-row flex-wrap items-center gap-1.5">
            <Pressable
              testID="routing-off-day-toggle"
              accessibilityRole="switch"
              accessibilityState={{ checked: snapshot.offDayMode }}
              onPress={onToggleOffDay}
              className={`rounded-full border px-2.5 py-1 ${
                snapshot.offDayMode
                  ? "border-indigo-500 bg-indigo-600"
                  : "border-slate-300 bg-white dark:border-zinc-700 dark:bg-zinc-800"
              }`}
            >
              <Text
                className={`text-[11px] font-semibold ${
                  snapshot.offDayMode
                    ? "text-white"
                    : "text-slate-700 dark:text-slate-200"
                }`}
              >
                {t("home.addMeal.routing.OFF_DAY_LABEL")}
              </Text>
            </Pressable>

            <Pressable
              testID="routing-strict-overflow-toggle"
              accessibilityRole="switch"
              accessibilityState={{ checked: snapshot.strictNoOverflow }}
              onPress={onToggleStrictNoOverflow}
              className={`rounded-full border px-2.5 py-1 ${
                snapshot.strictNoOverflow
                  ? "border-emerald-600 bg-emerald-600"
                  : "border-slate-300 bg-white dark:border-zinc-700 dark:bg-zinc-800"
              }`}
            >
              <Text
                className={`text-[11px] font-semibold ${
                  snapshot.strictNoOverflow
                    ? "text-white"
                    : "text-slate-700 dark:text-slate-200"
                }`}
              >
                {t("home.addMeal.routing.STRICT_NO_OVERFLOW")}
              </Text>
            </Pressable>

            <View className="rounded-full bg-white px-2.5 py-1 dark:bg-zinc-800">
              <Text className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                {t("home.addMeal.routing.FLEX_MARGIN_LABEL", {
                  kcal: snapshot.flexibilityMarginKcal,
                })}
              </Text>
            </View>
          </View>

          {/* Cross-signal read-only strip: beverage share, hydration, weekly smoothing */}
          <View className="flex-row flex-wrap items-center gap-1.5">
            <View className="rounded-lg bg-white px-2 py-1 dark:bg-zinc-800">
              <Text className="text-[11px] font-medium text-slate-700 dark:text-slate-200">
                {t("home.addMeal.routing.BEVERAGE_SHARE", {
                  kcal: snapshot.beverageCalories,
                  pct: snapshot.beverageCalorieSharePct,
                })}
              </Text>
            </View>
            <View
              className={`rounded-lg px-2 py-1 ${
                snapshot.hydrationSummary.isOverflow
                  ? "bg-amber-100 dark:bg-amber-950/60"
                  : "bg-white dark:bg-zinc-800"
              }`}
            >
              <Text className="text-[11px] font-medium text-slate-700 dark:text-slate-200">
                {snapshot.hydrationSummary.isOverflow
                  ? t("home.addMeal.routing.HYDRATION_OVERFLOW", {
                      ml: snapshot.hydrationSummary.totalMl,
                    })
                  : t("home.addMeal.routing.HYDRATION_READONLY", {
                      ml: snapshot.hydrationSummary.totalMl,
                    })}
              </Text>
            </View>
            {snapshot.weeklySmoothing.evaluatedDays > 0 ? (
              <View className="rounded-lg bg-white px-2 py-1 dark:bg-zinc-800">
                <Text className="text-[11px] font-medium text-slate-700 dark:text-slate-200">
                  {[
                    t("home.addMeal.routing.WEEKLY_SMOOTHING_LABEL", {
                      avg: snapshot.weeklySmoothing.rollingAverageKcal,
                      goal: snapshot.weeklySmoothing.rollingGoalKcal,
                    }),
                    trendLabel,
                  ].join(" · ")}
                </Text>
              </View>
            ) : null}
          </View>

          {/* Explicit daily overage & locked overflow visibility */}
          {snapshot.isOverDailyGoal ? (
            <Text className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
              {t("home.addMeal.routing.REAL_OVERAGE_LABEL", {
                kcal: snapshot.realOverageKcal,
              })}
            </Text>
          ) : null}
          {snapshot.hasLockedOverflow ? (
            <Text className="text-[11px] font-semibold text-red-700 dark:text-red-300">
              {t("home.addMeal.routing.LOCKED_OVERFLOW_LABEL", {
                kcal: snapshot.lockedOverflowKcal,
              })}
            </Text>
          ) : null}

          {/* Per-slot targets list */}
          <View className="gap-1.5">
            {snapshot.slotBudgets.map((budget) => {
              const isEditing = editingSlotId === budget.slotId;
              const deltaText =
                budget.delta > 0
                  ? t("home.addMeal.routing.SLOT_DELTA_POS", {
                      delta: budget.delta,
                    })
                  : t("home.addMeal.routing.SLOT_DELTA_NEG", {
                      delta: budget.delta,
                    });
              return (
                <View
                  key={budget.slotId}
                  testID={`routing-budget-row-${budget.slotId}`}
                  className="flex-row items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-white px-2.5 py-1.5 dark:border-zinc-700 dark:bg-zinc-800"
                >
                  <View className="min-w-0 flex-1">
                    <Text
                      numberOfLines={1}
                      className="text-xs font-bold text-slate-900 dark:text-slate-100"
                      style={{ textAlign: isRTL ? "right" : "left" }}
                    >
                      {slotLabelResolver(budget.slotId)}
                    </Text>
                    <Text
                      className="text-[11px] text-slate-500 dark:text-slate-400"
                      style={{
                        textAlign: isRTL ? "right" : "left",
                        fontVariant: ["tabular-nums"],
                      }}
                    >
                      {[
                        t("home.addMeal.routing.SLOT_TARGET_LABEL", {
                          consumed: budget.consumed,
                          target: budget.target,
                        }),
                        deltaText,
                      ].join(" · ")}
                    </Text>
                  </View>

                  {isEditing ? (
                    <View className="flex-row items-center gap-1">
                      <TextInput
                        testID={`routing-target-input-${budget.slotId}`}
                        value={draftTargetText}
                        onChangeText={setDraftTargetText}
                        keyboardType="numeric"
                        className="w-16 rounded-lg border border-slate-300 bg-slate-50 px-1.5 py-0.5 text-center text-xs text-slate-900 dark:border-zinc-600 dark:bg-zinc-900 dark:text-slate-100"
                      />
                      <Pressable
                        testID={`routing-target-apply-${budget.slotId}`}
                        accessibilityRole="button"
                        onPress={() => handleApplyEdit(budget.slotId)}
                        className="rounded-lg bg-emerald-600 px-2 py-1"
                      >
                        <Text className="text-[11px] font-bold text-white">
                          {t("home.addMeal.routing.APPLY_TARGET")}
                        </Text>
                      </Pressable>
                    </View>
                  ) : (
                    <View className="flex-row items-center gap-1">
                      {budget.delta > 0 && !budget.isLocked && !snapshot.isPastDay ? (
                        <Pressable
                          testID={`routing-absorb-${budget.slotId}`}
                          accessibilityRole="button"
                          onPress={() => onAbsorbDelta(budget.slotId, budget.delta)}
                          className="rounded-lg bg-amber-100 px-2 py-1 dark:bg-amber-950/60"
                        >
                          <Text className="text-[10px] font-bold text-amber-800 dark:text-amber-200">
                            {t("home.addMeal.routing.ABSORB_DELTA")}
                          </Text>
                        </Pressable>
                      ) : null}

                      {!snapshot.isPastDay ? (
                        <>
                          <Pressable
                            testID={`routing-edit-target-${budget.slotId}`}
                            accessibilityRole="button"
                            accessibilityLabel={t("home.addMeal.routing.EDIT_TARGET")}
                            onPress={() => handleBeginEdit(budget)}
                            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                            style={{ minWidth: 36, minHeight: 36 }}
                            className="h-9 w-9 items-center justify-center rounded-lg bg-slate-100 dark:bg-zinc-700"
                          >
                            <Ionicons
                              name="create-outline"
                              size={16}
                              color={isDark ? "#E2E8F0" : "#334155"}
                            />
                          </Pressable>

                          <Pressable
                            testID={`routing-lock-target-${budget.slotId}`}
                            accessibilityRole="button"
                            accessibilityLabel={
                              budget.isLocked
                                ? t("home.addMeal.routing.SLOT_UNLOCK")
                                : t("home.addMeal.routing.SLOT_LOCK")
                            }
                            onPress={() => onToggleLockSlot(budget.slotId)}
                            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                            style={{ minWidth: 36, minHeight: 36 }}
                            className={`h-9 w-9 items-center justify-center rounded-lg ${
                              budget.isLocked
                                ? "bg-emerald-100 dark:bg-emerald-950/70"
                                : "bg-slate-100 dark:bg-zinc-700"
                            }`}
                          >
                            <Ionicons
                              name={
                                budget.isLocked
                                  ? "lock-closed"
                                  : "lock-open-outline"
                              }
                              size={15}
                              color={
                                budget.isLocked
                                  ? isDark
                                    ? "#34D399"
                                    : "#059669"
                                  : isDark
                                    ? "#CBD5E1"
                                    : "#475569"
                              }
                            />
                          </Pressable>
                        </>
                      ) : (
                        <Text className="text-[10px] font-semibold text-slate-400">
                          {t("home.addMeal.routing.HISTORICAL_LOCKED")}
                        </Text>
                      )}
                    </View>
                  )}
                </View>
              );
            })}
          </View>

          {/* Granular one-tap resets */}
          <View className="flex-row flex-wrap items-center gap-1.5 pt-1">
            <Pressable
              testID="routing-reset-distribution-btn"
              accessibilityRole="button"
              onPress={onResetDistribution}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 dark:border-zinc-700 dark:bg-zinc-800"
            >
              <Text className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                {t("home.addMeal.routing.RESET_DISTRIBUTION")}
              </Text>
            </Pressable>

            {selectedItemKey && hasLearnedPrefForSelectedItem ? (
              <Pressable
                testID="routing-reset-item-pref-btn"
                accessibilityRole="button"
                onPress={() => onResetItemPreference(selectedItemKey)}
                className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 dark:border-amber-700 dark:bg-amber-950/40"
              >
                <Text className="text-[11px] font-semibold text-amber-800 dark:text-amber-200">
                  {t("home.addMeal.routing.RESET_ITEM_PREF")}
                </Text>
              </Pressable>
            ) : null}

            <Pressable
              testID="routing-reset-all-prefs-btn"
              accessibilityRole="button"
              onPress={onResetAllPreferences}
              className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 dark:border-red-900 dark:bg-red-950/40"
            >
              <Text className="text-[11px] font-semibold text-red-700 dark:text-red-300">
                {t("home.addMeal.routing.RESET_ALL_PREFS")}
              </Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </View>
  );
};
