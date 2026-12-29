import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { isolateLtr } from "./helpers";
import { CheckboxRow } from "./ui";

export function VaultToggle({
  checked,
  onToggle,
  testID,
}: {
  checked: boolean;
  onToggle: () => void;
  testID?: string;
}) {
  const { t } = useTranslation();
  return (
    <View className="gap-1">
      <CheckboxRow
        checked={checked}
        label={t("dataLayout.dialogs.common.vaultToggle")}
        onToggle={onToggle}
        testID={testID}
      />
      {!checked ? (
        <Text className="text-xs font-semibold text-red-700 dark:text-red-300">
          {t("dataLayout.dialogs.common.permanentWarning")}
        </Text>
      ) : null}
    </View>
  );
}

export function PreviewBlock({
  entries,
  days,
  failed,
  previewDaysLabel,
  testID,
}: {
  entries: number;
  days: string[];
  failed: number;
  previewDaysLabel: string;
  testID?: string;
}) {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage ?? i18n.language ?? "ar";
  if (failed > 0) {
    return (
      <Text className="text-xs font-semibold text-red-700 dark:text-red-300">
        {t("dataLayout.dialogs.common.invalidDate")}
      </Text>
    );
  }
  if (entries === 0) {
    return (
      <Text className="text-xs text-zinc-500 dark:text-zinc-400">
        {t("dataLayout.dialogs.common.previewEmpty")}
      </Text>
    );
  }
  const shownDays = days.slice(0, 6).map((day) => isolateLtr(day)).join(", ");
  return (
    <View
      testID={testID}
      className="gap-1 rounded-xl bg-zinc-50 p-3 dark:bg-zinc-800"
    >
      <Text className="text-xs font-semibold text-zinc-800 dark:text-zinc-100">
        {t("dataLayout.dialogs.common.previewSummary", {
          entries,
          days: days.length,
        })}
      </Text>
      <Text className="text-[11px] text-zinc-600 dark:text-zinc-300">
        {t(previewDaysLabel, {
          days: shownDays,
          language,
        })}
      </Text>
    </View>
  );
}

export function VaultContextTagList({
  tags,
  testID,
}: {
  tags: string[];
  testID?: string;
}) {
  const { t } = useTranslation();
  if (!tags.length) return null;
  return (
    <View
      testID={testID}
      className="flex-row flex-wrap gap-1"
      accessibilityRole="summary"
      accessibilityLabel={t("dataLayout.recovery.contextTagsLabel", {
        tags: tags.map((tag) => t(`dataLayout.vaultContext.${tag}`)).join(", "),
      })}
    >
      {tags.map((tag) => (
        <Text
          key={tag}
          testID={testID ? `${testID}-${tag}` : undefined}
          className="rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] font-semibold text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
        >
          {t(`dataLayout.vaultContext.${tag}`)}
        </Text>
      ))}
    </View>
  );
}
