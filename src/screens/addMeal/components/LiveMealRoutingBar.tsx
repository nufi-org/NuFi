import React, { useCallback, useMemo, useState } from "react";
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

const useLiveMealRoutingBarState = ({
  snapshot,
  routingDecision,
  dismissedNoticeIds,
  slotLabelResolver,
  onUpdateSlotTarget,
}: Pick<
  LiveMealRoutingBarProps,
  | "snapshot"
  | "routingDecision"
  | "dismissedNoticeIds"
  | "slotLabelResolver"
  | "onUpdateSlotTarget"
>) => {
  const { t, i18n } = useTranslation();
  const { colorScheme } = useColorScheme();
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
  const reasonText = useMemo(
    () =>
      t("home.addMeal.routing.WHY_THIS_SLOT", {
        reason: t(getReasonLabelKey(routingDecision)),
      }),
    [routingDecision, t],
  );
  const primaryNoticeText = useMemo(
    () =>
      primaryNotice
        ? formatRoutingNoticeText({
            t,
            notice: primaryNotice,
            slotLabelResolver,
          })
        : "",
    [primaryNotice, slotLabelResolver, t],
  );
  const handleTogglePanel = useCallback(() => {
    setPanelOpen((prev) => !prev);
  }, []);
  const handleBeginEdit = useCallback((budget: SlotBudgetSnapshot) => {
    setEditingSlotId(budget.slotId);
    setDraftTargetText(String(budget.target));
  }, []);
  const handleApplyEdit = useCallback(
    (slotId: string) => {
      const parsed = Number(draftTargetText.trim());
      if (Number.isFinite(parsed) && parsed >= 0) {
        onUpdateSlotTarget(slotId, Math.round(parsed));
      }
      setEditingSlotId(null);
      setDraftTargetText("");
    },
    [draftTargetText, onUpdateSlotTarget],
  );
  return {
    isDark: colorScheme === "dark",
    isRTL: i18n.dir() === "rtl",
    panelOpen,
    editingSlotId,
    draftTargetText,
    setDraftTargetText,
    primaryNotice,
    trendLabel,
    reasonText,
    primaryNoticeText,
    handleTogglePanel,
    handleBeginEdit,
    handleApplyEdit,
  };
};

const LiveMealRoutingBarComponent: React.FC<LiveMealRoutingBarProps> = ({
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
  const state = useLiveMealRoutingBarState({
    snapshot,
    routingDecision,
    dismissedNoticeIds,
    slotLabelResolver,
    onUpdateSlotTarget,
  });

  return (
    <View
      testID="live-meal-routing-bar"
      className="border-b border-slate-100 bg-white px-3 pb-2 pt-1 dark:border-zinc-900 dark:bg-black"
      style={{ direction: state.isRTL ? "rtl" : "ltr" }}
    >
      <RoutingSlotChips
        slotBudgets={snapshot.slotBudgets}
        activeSlotId={activeSlotId}
        offDayMode={snapshot.offDayMode}
        isDark={state.isDark}
        slotLabelResolver={slotLabelResolver}
        onSelectSlot={onSelectSlot}
      />
      <RoutingReasonRow
        reasonText={state.reasonText}
        canUndoDraft={canUndoDraft}
        isDark={state.isDark}
        panelOpen={state.panelOpen}
        onUndoDraft={onUndoDraft}
        onTogglePanel={state.handleTogglePanel}
      />
      {state.primaryNotice ? (
        <RoutingNoticeBanner
          notice={state.primaryNotice}
          text={state.primaryNoticeText}
          isRTL={state.isRTL}
          onDismiss={onDismissNotice}
        />
      ) : null}
      {state.panelOpen ? (
        <RoutingBudgetsPanel
          snapshot={snapshot}
          isDark={state.isDark}
          isRTL={state.isRTL}
          trendLabel={state.trendLabel}
          editingSlotId={state.editingSlotId}
          draftTargetText={state.draftTargetText}
          slotLabelResolver={slotLabelResolver}
          onChangeDraftTarget={state.setDraftTargetText}
          onApplyEdit={state.handleApplyEdit}
          onAbsorbDelta={onAbsorbDelta}
          onBeginEdit={state.handleBeginEdit}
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

export const LiveMealRoutingBar = React.memo(LiveMealRoutingBarComponent);
LiveMealRoutingBar.displayName = "LiveMealRoutingBar";
