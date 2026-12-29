import React, { useMemo, useState } from "react";
import { View } from "react-native";
import { useColorScheme } from "nativewind";
import { useTranslation } from "react-i18next";
import type {
  LiveMealSnapshot,
  RoutedItemDecision,
  RoutingNotice,
  SlotBudgetSnapshot,
} from "@/src/utils/nutritionSystem";
import { RoutingBudgetsPanel } from "./liveMealRouting/RoutingBudgetsPanel";
import { RoutingNoticeBanner } from "./liveMealRouting/RoutingNoticeBanner";
import { RoutingReasonRow } from "./liveMealRouting/RoutingReasonRow";
import { RoutingSlotChips } from "./liveMealRouting/RoutingSlotChips";
import {
  formatRoutingNoticeText,
  getReasonLabelKey,
  resolveTrendLabel,
} from "./liveMealRouting/helpers";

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
      snapshot.notices.filter((n) => !dismissedNoticeIds.includes(n.id)),
    [dismissedNoticeIds, snapshot.notices],
  );
  const primaryNotice: RoutingNotice | null = visibleNotices[0] ?? null;
  const trendLabel = useMemo(
    () => resolveTrendLabel(t, snapshot.weeklySmoothing),
    [snapshot.weeklySmoothing, t],
  );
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
      <RoutingSlotChips
        slotBudgets={snapshot.slotBudgets}
        activeSlotId={activeSlotId}
        offDayMode={snapshot.offDayMode}
        isDark={isDark}
        slotLabelResolver={slotLabelResolver}
        onSelectSlot={onSelectSlot}
      />
      <RoutingReasonRow
        reasonText={reasonText}
        canUndoDraft={canUndoDraft}
        isDark={isDark}
        panelOpen={panelOpen}
        onUndoDraft={onUndoDraft}
        onTogglePanel={() => setPanelOpen((prev) => !prev)}
      />
      {primaryNotice ? (
        <RoutingNoticeBanner
          notice={primaryNotice}
          text={formatRoutingNoticeText({ t, notice: primaryNotice, slotLabelResolver })}
          isRTL={isRTL}
          onDismiss={onDismissNotice}
        />
      ) : null}
      {panelOpen ? (
        <RoutingBudgetsPanel
          snapshot={snapshot}
          isDark={isDark}
          isRTL={isRTL}
          trendLabel={trendLabel}
          editingSlotId={editingSlotId}
          draftTargetText={draftTargetText}
          slotLabelResolver={slotLabelResolver}
          onChangeDraftTarget={setDraftTargetText}
          onApplyEdit={handleApplyEdit}
          onAbsorbDelta={onAbsorbDelta}
          onBeginEdit={handleBeginEdit}
          onToggleLockSlot={onToggleLockSlot}
          onToggleOffDay={onToggleOffDay}
          onToggleStrictNoOverflow={onToggleStrictNoOverflow}
          onResetDistribution={onResetDistribution}
          onResetItemPreference={onResetItemPreference}
          onResetAllPreferences={onResetAllPreferences}
          selectedItemKey={selectedItemKey}
          hasLearnedPrefForSelectedItem={hasLearnedPrefForSelectedItem}
        />
      ) : null}
    </View>
  );
};
