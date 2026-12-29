import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { getDataLayoutStatus } from "../status";
import type { getVaultSummary } from "../vault";
import { ActionButton } from "./ActionButton";
import { formatDateTime, isolateLtr } from "./helpers";
import { VaultContextTagList } from "./previewUi";
import { SectionCard } from "./ui";

type DataLayoutStatus = ReturnType<typeof getDataLayoutStatus>;
type VaultSummary = ReturnType<typeof getVaultSummary>;

const hasVaultExpiry = (status: DataLayoutStatus): boolean => {
  if (status.vaultBatches <= 0) return false;
  return Boolean(status.nextVaultExpiryAt);
};

function VaultBadge({
  status,
  language,
}: {
  status: DataLayoutStatus;
  language: string;
}) {
  const { t } = useTranslation();
  if (hasVaultExpiry(status)) {
    return (
      <Text
        testID="data-layout-vault-badge"
        className="self-start rounded-full bg-emerald-100 px-2 py-1 text-xs font-semibold text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200"
      >
        {t("dataLayout.recovery.badgeCount", {
          count: status.vaultEntries,
          date: isolateLtr(
            formatDateTime(status.nextVaultExpiryAt ?? "", language),
          ),
        })}
      </Text>
    );
  }
  return (
    <Text
      testID="data-layout-vault-badge"
      className="self-start rounded-full bg-zinc-100 px-2 py-1 text-xs font-semibold text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
    >
      {t("dataLayout.recovery.badgeEmpty")}
    </Text>
  );
}

export function RecoverySection({
  status,
  vaultSummary,
  language,
  busy,
  onOpenVault,
  onPurgeVault,
}: {
  status: DataLayoutStatus;
  vaultSummary: VaultSummary;
  language: string;
  busy: boolean;
  onOpenVault: () => void;
  onPurgeVault: () => void;
}) {
  const { t } = useTranslation();
  const contextTags = Array.from(
    new Set(
      vaultSummary.batches.flatMap((batch) => batch.metadata.contextTags ?? []),
    ),
  );
  return (
    <SectionCard
      title={t("dataLayout.sections.recovery")}
      testID="data-layout-recovery-section"
    >
      <View className="gap-2">
        <Text className="text-base font-bold text-emerald-900 dark:text-emerald-100">
          {t("dataLayout.recovery.title")}
        </Text>
        <Text className="text-xs text-zinc-600 dark:text-zinc-300">
          {t("dataLayout.recovery.subtitle")}
        </Text>
        <VaultBadge status={status} language={language} />
        {vaultSummary.batches.length > 0 ? (
          <VaultContextTagList
            testID="data-layout-vault-context-tags"
            tags={contextTags}
          />
        ) : null}
        <View className="flex-row flex-wrap gap-2">
          <ActionButton
            testID="data-layout-open-recovery"
            label={t("dataLayout.recovery.button")}
            accessibilityLabel={t("dataLayout.recovery.button")}
            accessibilityHint={t("dataLayout.recovery.subtitle")}
            onPress={onOpenVault}
            disabled={busy}
            variant="primary"
          />
          <ActionButton
            testID="data-layout-purge-vault"
            label={t("dataLayout.recovery.purgeButton")}
            accessibilityLabel={t("dataLayout.recovery.purgeButton")}
            accessibilityHint={t("dataLayout.recovery.purgeDialogBody", {
              count: status.vaultBatches,
            })}
            onPress={onPurgeVault}
            disabled={busy || status.vaultBatches === 0}
            variant="dangerOutline"
          />
        </View>
      </View>
    </SectionCard>
  );
}
