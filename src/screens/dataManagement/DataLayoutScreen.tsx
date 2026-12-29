import ScreenView from "@/src/components/ScreenView";
import { useTranslation } from "react-i18next";
import { I18nManager, Text, View } from "react-native";
import { OutcomeBanner, UndoBanner } from "./dataLayout/Banners";
import { HighRiskSection } from "./dataLayout/HighRiskSection";
import { LabSection } from "./dataLayout/LabSection";
import { LayoutConfirmDialogs } from "./dataLayout/LayoutConfirmDialogs";
import { LayoutsSection } from "./dataLayout/LayoutsSection";
import { LogCleanupDialogs } from "./dataLayout/LogCleanupDialogs";
import { LogsSection } from "./dataLayout/LogsSection";
import { MaintenanceConfirmDialogs } from "./dataLayout/MaintenanceConfirmDialogs";
import { RecoverySection } from "./dataLayout/RecoverySection";
import { RiskAndVaultDialogs } from "./dataLayout/RiskAndVaultDialogs";
import { useDataLayoutDialogs } from "./dataLayout/useDataLayoutDialogs";
import { useDataLayoutHandlers } from "./dataLayout/useDataLayoutHandlers";
import { useDataLayoutState } from "./dataLayout/useDataLayoutState";

export default function DataLayoutScreen() {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage ?? i18n.language ?? "ar";
  const isRTL = i18n.dir(language) === "rtl" || I18nManager.isRTL;
  const state = useDataLayoutState();
  const handlers = useDataLayoutHandlers({
    dialog: state.dialog,
    runAction: state.runAction,
    setUndoNotice: state.setUndoNotice,
  });
  const dialogs = useDataLayoutDialogs(state.setDialog);
  const { status, layoutOptions, globalUndoAvailable, preferenceUndoAvailable, vaultSummary } =
    state.snapshot;
  const handleUndo = () => {
    if (state.undoNotice) handlers.runUndo(state.undoNotice);
  };
  return (
    <ScreenView scrollable padding>
      <View style={{ direction: isRTL ? "rtl" : "ltr" }} className="gap-4 pb-8">
        <View className="gap-1">
          <Text className="text-2xl font-bold text-zinc-900 dark:text-white">
            {t("dataLayout.title")}
          </Text>
          <Text className="text-sm text-zinc-600 dark:text-zinc-300">
            {t("dataLayout.introduction")}
          </Text>
        </View>
        <UndoBanner
          undoNotice={state.undoNotice}
          onUndo={handleUndo}
          busy={state.busy}
        />
        <OutcomeBanner outcome={state.outcome} language={language} />
        <RecoverySection
          status={status}
          vaultSummary={vaultSummary}
          language={language}
          busy={state.busy}
          onOpenVault={dialogs.openVault}
          onPurgeVault={dialogs.openPurgeVault}
        />
        <LayoutsSection
          status={status}
          layoutOptions={layoutOptions}
          isRTL={isRTL}
          language={language}
          busy={state.busy}
          globalUndoAvailable={globalUndoAvailable}
          preferenceUndoAvailable={preferenceUndoAvailable}
          onClearDialog={dialogs.closeDialog}
          onResetScreen={dialogs.openScreenReset}
          onSaveSnapshot={handlers.handleSaveSnapshot}
          onRestoreSnapshot={handlers.handleRestoreSnapshot}
          onOpenGlobalReset={dialogs.openGlobalReset}
          onOpenPreferencesReset={dialogs.openPreferencesReset}
          onUndo={handlers.runUndo}
        />
        <LogsSection
          status={status}
          busy={state.busy}
          onOpenFoodLog={dialogs.openFoodLog}
          onOpenHistory={dialogs.openHistory}
          onOpenWeightLog={dialogs.openWeightLog}
        />
        <LabSection busy={state.busy} onOpenLab={dialogs.openLab} />
        <HighRiskSection
          busy={state.busy}
          onOpenAllEntries={dialogs.openAllEntries}
          onOpenFactoryReset={dialogs.openFactoryReset}
        />
      </View>
      <LayoutConfirmDialogs
        dialog={state.dialog}
        busy={state.busy}
        onClose={dialogs.closeDialog}
        onScreenReset={handlers.handleScreenResetConfirm}
        onGlobalReset={handlers.handleGlobalLayoutConfirm}
        onPreferencesReset={handlers.handlePreferencesConfirm}
      />
      <MaintenanceConfirmDialogs
        dialog={state.dialog}
        busy={state.busy}
        vaultBatchCount={status.vaultBatches}
        onClose={dialogs.closeDialog}
        onLabCleanup={handlers.handleLabCleanup}
        onPurgeVault={handlers.handlePurgeVault}
      />
      <LogCleanupDialogs
        dialog={state.dialog}
        busy={state.busy}
        onClose={dialogs.closeDialog}
        onFoodConfirm={handlers.handleFoodConfirm}
        onHistoryConfirm={handlers.handleHistoryConfirm}
        onWeightConfirm={handlers.handleWeightConfirm}
      />
      <RiskAndVaultDialogs
        dialog={state.dialog}
        batches={vaultSummary.batches}
        busy={state.busy}
        language={language}
        onClose={dialogs.closeDialog}
        onRestoreBatch={handlers.handleRestoreBatch}
        onRestoreAll={handlers.handleRestoreAll}
        onAllEntriesConfirm={handlers.handleAllEntriesConfirm}
        onFactoryReset={handlers.handleFactoryReset}
      />
    </ScreenView>
  );
}
