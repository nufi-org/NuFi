import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { VaultBatch } from "../types";
import { ActionButton } from "./ActionButton";
import { formatDateTime, formatDayRange, isolateLtr } from "./helpers";
import { VaultContextTagList } from "./previewUi";
import { ModalShell } from "./ui";

function VaultBatchCard({
  batch,
  language,
  busy,
  onRestoreBatch,
}: {
  batch: VaultBatch;
  language: string;
  busy: boolean;
  onRestoreBatch: (batchId: string) => void;
}) {
  const { t } = useTranslation();
  const scopeLabel = batch.metadata.labelKey
    ? t(batch.metadata.labelKey)
    : t(`dataLayout.vaultScope.${batch.scope}`);
  const range = formatDayRange(batch.metadata.startDay, batch.metadata.endDay);
  return (
    <View
      testID={`data-layout-vault-batch-${batch.id}`}
      className="gap-2 rounded-xl border border-zinc-200 p-3 dark:border-zinc-700"
    >
      <Text className="text-sm font-semibold text-zinc-900 dark:text-white">
        {scopeLabel}
      </Text>
      {batch.metadata.contextTags?.length ? (
        <VaultContextTagList
          testID={`data-layout-vault-context-${batch.id}`}
          tags={batch.metadata.contextTags}
        />
      ) : null}
      {range ? (
        <Text className="text-xs text-zinc-600 dark:text-zinc-300">
          {t("dataLayout.recovery.rangeLabel", { range })}
        </Text>
      ) : null}
      <Text className="text-xs text-zinc-600 dark:text-zinc-300">
        {t("dataLayout.recovery.batchMeta", {
          entries: batch.entries,
          deletedAt: isolateLtr(formatDateTime(batch.deletedAt, language)),
          expiresAt: isolateLtr(formatDateTime(batch.expiresAt, language)),
        })}
      </Text>
      <ActionButton
        compact
        testID={`data-layout-vault-restore-${batch.id}`}
        label={t("dataLayout.recovery.restoreButton")}
        accessibilityLabel={t("dataLayout.recovery.restoreButton")}
        onPress={() => onRestoreBatch(batch.id)}
        disabled={busy}
        variant="primary"
      />
    </View>
  );
}

export function VaultDialog({
  batches,
  busy,
  language,
  onCancel,
  onRestoreBatch,
  onRestoreAll,
}: {
  batches: VaultBatch[];
  busy: boolean;
  language: string;
  onCancel: () => void;
  onRestoreBatch: (batchId: string) => void;
  onRestoreAll: () => void;
}) {
  const { t } = useTranslation();
  return (
    <ModalShell
      testID="data-layout-vault-dialog"
      title={t("dataLayout.recovery.button")}
      onCancel={onCancel}
      cancelLabel={t("dataLayout.recovery.close")}
    >
      {batches.length === 0 ? (
        <Text className="text-sm text-zinc-600 dark:text-zinc-300">
          {t("dataLayout.recovery.emptyDialogBody")}
        </Text>
      ) : (
        <>
          <Text className="text-xs font-semibold text-zinc-700 dark:text-zinc-200">
            {t("dataLayout.recovery.listTitle")}
          </Text>
          {batches.map((batch) => (
            <VaultBatchCard
              key={batch.id}
              batch={batch}
              language={language}
              busy={busy}
              onRestoreBatch={onRestoreBatch}
            />
          ))}
          <ActionButton
            testID="data-layout-vault-restore-all"
            label={t("dataLayout.recovery.restoreAllButton")}
            accessibilityLabel={t("dataLayout.recovery.restoreAllButton")}
            onPress={onRestoreAll}
            disabled={busy}
            variant="neutral"
          />
        </>
      )}
      <ActionButton
        testID="data-layout-vault-close"
        label={t("dataLayout.recovery.close")}
        accessibilityLabel={t("dataLayout.recovery.close")}
        onPress={onCancel}
        disabled={busy}
        variant="neutral"
      />
    </ModalShell>
  );
}
