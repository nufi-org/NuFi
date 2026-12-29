import { useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { getLayoutScreenOptions } from "../layoutManager";
import {
  getPersonalLayoutSnapshotInfo,
  hasUndoSnapshot,
} from "../layoutManager";
import type { getDataLayoutStatus } from "../status";
import { ActionButton } from "./ActionButton";
import type { UndoNotice } from "./helpers";
import { formatDateTime, isolateLtr } from "./helpers";
import { SectionCard } from "./ui";

type LayoutOption = ReturnType<typeof getLayoutScreenOptions>[number];
type DataLayoutStatus = ReturnType<typeof getDataLayoutStatus>;

function LayoutScreenStatus({
  option,
  isRTL,
  language,
}: {
  option: LayoutOption;
  isRTL: boolean;
  language: string;
}) {
  const { t } = useTranslation();
  return (
    <View className="flex-1 gap-1">
      <Text
        style={{
          writingDirection: isRTL ? "rtl" : "ltr",
          textAlign: isRTL ? "right" : "left",
        }}
        className="text-sm font-semibold text-zinc-900 dark:text-white"
      >
        {t(option.titleKey)}
      </Text>
      <View className="flex-row flex-wrap gap-1">
        <Text
          testID={`data-layout-screen-status-${option.id}`}
          className={`self-start rounded-full px-2 py-0.5 text-[11px] font-semibold ${
            option.overridden
              ? "bg-amber-100 text-amber-900 dark:bg-amber-900/50 dark:text-amber-100"
              : "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
          }`}
        >
          {option.overridden
            ? t("dataLayout.layouts.screenOverridden")
            : t("dataLayout.layouts.screenDefault")}
        </Text>
        {hasUndoSnapshot(option.id) ? (
          <Text className="self-start rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-semibold text-sky-800 dark:bg-sky-900/50 dark:text-sky-200">
            {t("dataLayout.layouts.undoAvailable")}
          </Text>
        ) : null}
      </View>
      {option.hasPersonalSnapshot ? (
        <Text className="text-[11px] text-zinc-500 dark:text-zinc-400">
          {t("dataLayout.layouts.screenSnapshot", {
            date: isolateLtr(
              formatDateTime(
                getPersonalLayoutSnapshotInfo(option.id)?.savedAt ?? "",
                language,
              ),
            ),
          })}
        </Text>
      ) : null}
    </View>
  );
}

function LayoutScreenButtons({
  option,
  busy,
  onReset,
  onSaveSnapshot,
  onRestoreSnapshot,
}: {
  option: LayoutOption;
  busy: boolean;
  onReset: (option: LayoutOption) => void;
  onSaveSnapshot: (screenId: string) => void;
  onRestoreSnapshot: (screenId: string) => void;
}) {
  const { t } = useTranslation();
  const title = t(option.titleKey);
  return (
    <View className="flex-row flex-wrap gap-2">
      <ActionButton
        compact
        testID={`data-layout-restore-screen-${option.id}`}
        label={t("dataLayout.layouts.restoreScreenButton")}
        accessibilityLabel={`${t(
          "dataLayout.layouts.restoreScreenButton",
        )} ${title}`}
        accessibilityHint={t("dataLayout.layouts.restoreDefaultHint")}
        onPress={() => onReset(option)}
        disabled={busy || !option.overridden}
        variant="neutral"
      />
      <ActionButton
        compact
        testID={`data-layout-save-snapshot-${option.id}`}
        label={t("dataLayout.layouts.saveSnapshotButton")}
        accessibilityLabel={`${t("dataLayout.layouts.saveSnapshotButton")} ${title}`}
        onPress={() => onSaveSnapshot(option.id)}
        disabled={busy}
        variant="neutral"
      />
      {option.hasPersonalSnapshot ? (
        <ActionButton
          compact
          testID={`data-layout-restore-snapshot-${option.id}`}
          label={t("dataLayout.layouts.restoreSnapshotButton")}
          accessibilityLabel={`${t(
            "dataLayout.layouts.restoreSnapshotButton",
          )} ${title}`}
          onPress={() => onRestoreSnapshot(option.id)}
          disabled={busy}
          variant="successOutline"
        />
      ) : null}
    </View>
  );
}

function LayoutScreenRow({
  option,
  isRTL,
  language,
  busy,
  onReset,
  onSaveSnapshot,
  onRestoreSnapshot,
}: {
  option: LayoutOption;
  isRTL: boolean;
  language: string;
  busy: boolean;
  onReset: (option: LayoutOption) => void;
  onSaveSnapshot: (screenId: string) => void;
  onRestoreSnapshot: (screenId: string) => void;
}) {
  return (
    <View
      testID={`data-layout-screen-row-${option.id}`}
      className="gap-2 rounded-xl border border-zinc-200 p-3 dark:border-zinc-700"
    >
      <View className="flex-row flex-wrap items-center justify-between gap-2">
        <LayoutScreenStatus option={option} isRTL={isRTL} language={language} />
      </View>
      <LayoutScreenButtons
        option={option}
        busy={busy}
        onReset={onReset}
        onSaveSnapshot={onSaveSnapshot}
        onRestoreSnapshot={onRestoreSnapshot}
      />
    </View>
  );
}

function LayoutScreensList({
  layoutOptions,
  isRTL,
  language,
  busy,
  globalUndoAvailable,
  onResetScreen,
  onSaveSnapshot,
  onRestoreSnapshot,
  onUndo,
}: {
  layoutOptions: LayoutOption[];
  isRTL: boolean;
  language: string;
  busy: boolean;
  globalUndoAvailable: boolean;
  onResetScreen: (option: LayoutOption) => void;
  onSaveSnapshot: (screenId: string) => void;
  onRestoreSnapshot: (screenId: string) => void;
  onUndo: (notice: Exclude<UndoNotice, null>) => void;
}) {
  const { t } = useTranslation();
  return (
    <View className="gap-2">
      {layoutOptions.map((option) => (
        <LayoutScreenRow
          key={option.id}
          option={option}
          isRTL={isRTL}
          language={language}
          busy={busy}
          onReset={onResetScreen}
          onSaveSnapshot={onSaveSnapshot}
          onRestoreSnapshot={onRestoreSnapshot}
        />
      ))}
      {globalUndoAvailable ? (
        <ActionButton
          compact
          testID="data-layout-undo-global-persistent"
          label={t("dataLayout.layouts.undoLayoutButton")}
          accessibilityLabel={t("dataLayout.layouts.undoLayoutButton")}
          onPress={() => onUndo({ kind: "global" })}
          disabled={busy}
          variant="neutral"
        />
      ) : null}
    </View>
  );
}

function GlobalResetBlock({
  busy,
  onOpenGlobalReset,
}: {
  busy: boolean;
  onOpenGlobalReset: () => void;
}) {
  const { t } = useTranslation();
  return (
    <View className="gap-1 border-t border-zinc-200 pt-3 dark:border-zinc-700">
      <Text className="text-xs text-zinc-600 dark:text-zinc-300">
        {t("dataLayout.layouts.globalResetSummary")}
      </Text>
      <ActionButton
        testID="data-layout-reset-global"
        label={t("dataLayout.layouts.globalResetButton")}
        accessibilityLabel={t("dataLayout.layouts.globalResetButton")}
        accessibilityHint={t("dataLayout.layouts.globalResetSummary")}
        onPress={onOpenGlobalReset}
        disabled={busy}
        variant="neutral"
      />
    </View>
  );
}

function PreferencesResetBlock({
  overridden,
  busy,
  preferenceUndoAvailable,
  onOpenPreferencesReset,
  onUndo,
}: {
  overridden: number;
  busy: boolean;
  preferenceUndoAvailable: boolean;
  onOpenPreferencesReset: () => void;
  onUndo: (notice: Exclude<UndoNotice, null>) => void;
}) {
  const { t } = useTranslation();
  return (
    <View className="gap-1 border-t border-zinc-200 pt-3 dark:border-zinc-700">
      <Text className="text-xs text-zinc-600 dark:text-zinc-300">
        {t("dataLayout.layouts.preferencesSummary", {
          overridden,
          total: 4,
        })}
      </Text>
      <View className="flex-row flex-wrap gap-2">
        <ActionButton
          testID="data-layout-reset-preferences"
          label={t("dataLayout.layouts.preferencesButton")}
          accessibilityLabel={t("dataLayout.layouts.preferencesButton")}
          onPress={onOpenPreferencesReset}
          disabled={busy}
          variant="neutral"
        />
        {preferenceUndoAvailable ? (
          <ActionButton
            compact
            testID="data-layout-undo-preferences-persistent"
            label={t("dataLayout.layouts.undoPreferencesButton")}
            accessibilityLabel={t(
              "dataLayout.layouts.undoPreferencesButton",
            )}
            onPress={() => onUndo({ kind: "preferences" })}
            disabled={busy}
            variant="neutral"
          />
        ) : null}
      </View>
    </View>
  );
}

export function LayoutsSection({
  status,
  layoutOptions,
  isRTL,
  language,
  busy,
  globalUndoAvailable,
  preferenceUndoAvailable,
  onClearDialog,
  onResetScreen,
  onSaveSnapshot,
  onRestoreSnapshot,
  onOpenGlobalReset,
  onOpenPreferencesReset,
  onUndo,
}: {
  status: DataLayoutStatus;
  layoutOptions: LayoutOption[];
  isRTL: boolean;
  language: string;
  busy: boolean;
  globalUndoAvailable: boolean;
  preferenceUndoAvailable: boolean;
  onClearDialog: () => void;
  onResetScreen: (option: LayoutOption) => void;
  onSaveSnapshot: (screenId: string) => void;
  onRestoreSnapshot: (screenId: string) => void;
  onOpenGlobalReset: () => void;
  onOpenPreferencesReset: () => void;
  onUndo: (notice: Exclude<UndoNotice, null>) => void;
}) {
  const { t } = useTranslation();
  const [screensExpanded, setScreensExpanded] = useState(false);
  const toggleScreens = () => {
    onClearDialog();
    setScreensExpanded((value) => !value);
  };
  const toggleKey = screensExpanded
    ? "dataLayout.layouts.hideScreens"
    : "dataLayout.layouts.openScreens";
  return (
    <SectionCard
      title={t("dataLayout.sections.layouts")}
      testID="data-layout-layouts-section"
    >
      <View className="gap-3">
        <View className="gap-1">
          <Text className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            {t("dataLayout.layouts.summary", {
              screens: status.customLayoutScreens,
              snapshots: status.personalSnapshots,
            })}
          </Text>
          <Text className="text-xs text-zinc-500 dark:text-zinc-400">
            {t("dataLayout.layouts.personalSnapshotSeparate")}
          </Text>
        </View>
        <ActionButton
          testID="data-layout-toggle-screens"
          label={t(toggleKey)}
          accessibilityLabel={t(toggleKey)}
          onPress={toggleScreens}
          variant="neutral"
        />
        {screensExpanded ? (
          <LayoutScreensList
            layoutOptions={layoutOptions}
            isRTL={isRTL}
            language={language}
            busy={busy}
            globalUndoAvailable={globalUndoAvailable}
            onResetScreen={onResetScreen}
            onSaveSnapshot={onSaveSnapshot}
            onRestoreSnapshot={onRestoreSnapshot}
            onUndo={onUndo}
          />
        ) : null}
        <GlobalResetBlock
          busy={busy}
          onOpenGlobalReset={onOpenGlobalReset}
        />
        <PreferencesResetBlock
          overridden={status.preferenceOverrides}
          busy={busy}
          preferenceUndoAvailable={preferenceUndoAvailable}
          onOpenPreferencesReset={onOpenPreferencesReset}
          onUndo={onUndo}
        />
      </View>
    </SectionCard>
  );
}
