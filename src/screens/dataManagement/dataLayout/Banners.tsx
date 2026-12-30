import { Text, View } from "react-native";
import { DisclosureSection } from "@/src/components/shared/DisclosureSection";
import { useTranslation } from "react-i18next";
import type { DataOperationOutcome } from "../types";
import type { UndoNotice } from "./helpers";
import { formatDateTime, isolateLtr } from "./helpers";
import { ActionButton } from "./ActionButton";

const resolveSummary = ({
  outcome,
  t,
}: {
  outcome: DataOperationOutcome;
  t: ReturnType<typeof useTranslation>["t"];
}) => {
  if (outcome.failed > 0) {
    return {
      className: "text-sm font-bold text-red-800 dark:text-red-200",
      text: t("dataLayout.outcome.partialFailure", {
        deleted: outcome.deleted,
        skipped: outcome.skipped,
        failed: outcome.failed,
      }),
    };
  }
  if (outcome.restored !== undefined) {
    return {
      className: "text-sm font-semibold text-emerald-900 dark:text-emerald-100",
      text: t("dataLayout.outcome.restored", {
        restored: outcome.restored,
        skipped: outcome.skipped,
        failed: outcome.failed,
      }),
    };
  }
  return {
    className: "text-sm font-semibold text-emerald-900 dark:text-emerald-100",
    text: t("dataLayout.outcome.completed", {
      deleted: outcome.deleted,
      skipped: outcome.skipped,
      failed: outcome.failed,
    }),
  };
};

function VaultOutcomeLines({
  outcome,
  language,
  t,
}: {
  outcome: DataOperationOutcome;
  language: string;
  t: ReturnType<typeof useTranslation>["t"];
}) {
  if (outcome.vault?.status !== "written") {
    if (outcome.vault?.status !== "failed") return null;
    return (
      <Text className="text-xs font-semibold text-red-800 dark:text-red-200">
        {t("dataLayout.outcome.vaultFailed")}
      </Text>
    );
  }
  const writtenEntries = outcome.vault.writtenEntries ?? 0;
  if (writtenEntries <= 0) return null;
  const expiry =
    outcome.vault.expiresAt !== undefined
      ? isolateLtr(formatDateTime(outcome.vault.expiresAt, language))
      : "";
  return (
    <Text className="text-xs text-emerald-900 dark:text-emerald-200">
      {t("dataLayout.outcome.vaultWritten", {
        entries: outcome.vault.writtenEntries,
        date: expiry,
      })}
    </Text>
  );
}

export function OutcomeBanner({
  outcome,
  language,
}: {
  outcome: DataOperationOutcome | null;
  language: string;
}) {
  const { t } = useTranslation();
  if (!outcome) return null;
  const isPartialFailure = outcome.failed > 0;
  const errorsText = outcome.errors?.join(" · ");
  const summary = resolveSummary({ outcome, t });
  return (
    <View
      testID="data-layout-outcome-banner"
      accessibilityRole="alert"
      className={`gap-1 rounded-xl border p-3 ${
        isPartialFailure
          ? "border-red-300 bg-red-50 dark:border-red-800 dark:bg-red-950/40"
          : "border-emerald-200 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950/40"
      }`}
    >
      <Text className={summary.className}>{summary.text}</Text>
      <VaultOutcomeLines outcome={outcome} language={language} t={t} />
      {errorsText ? (
        <DisclosureSection
          title={t("General.DETAILS_DIAGNOSTICS")}
          testID="data-layout-outcome-details"
        >
          <Text className="text-xs text-red-700 dark:text-red-300">
            {t("dataLayout.outcome.errorsLabel", { errors: errorsText })}
          </Text>
        </DisclosureSection>
      ) : null}
    </View>
  );
}

const resolveUndoMessageKey = (notice: UndoNotice): string => {
  if (!notice) return "";
  if (notice.kind === "screen") return "dataLayout.layouts.screenResetDone";
  if (notice.kind === "global") return "dataLayout.layouts.globalResetDone";
  return "dataLayout.layouts.preferencesResetDone";
};

export function UndoBanner({
  undoNotice,
  onUndo,
  busy,
}: {
  undoNotice: UndoNotice;
  onUndo: () => void;
  busy: boolean;
}) {
  const { t } = useTranslation();
  if (!undoNotice) return null;
  const messageKey = resolveUndoMessageKey(undoNotice);
  return (
    <View
      testID="data-layout-undo-banner"
      className="flex-row items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3 dark:border-amber-800 dark:bg-amber-950/40"
    >
      <Text className="flex-1 text-sm text-amber-900 dark:text-amber-100">
        {t(messageKey)}
      </Text>
      <ActionButton
        compact
        testID="data-layout-undo-button"
        label={t("dataLayout.layouts.undoButton")}
        accessibilityLabel={t("dataLayout.layouts.undoButton")}
        onPress={onUndo}
        disabled={busy}
      />
    </View>
  );
}
