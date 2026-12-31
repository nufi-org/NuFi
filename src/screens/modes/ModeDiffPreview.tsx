import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import type { ModeDiffEntry } from "@/src/modes/types";
import { getModePalette } from "./modeTheme";

function formatDiffValue(
  entry: ModeDiffEntry,
  rawValue: string | number | boolean,
  t: ReturnType<typeof useTranslation>["t"],
): string {
  if (entry.key === "mode") {
    return t(`modes.cards.${String(rawValue)}.title`);
  }
  if (entry.key === "density") {
    return t(`modes.tags.density.${String(rawValue)}`);
  }
  if (entry.key === "detailLevel") {
    return t(`modes.tags.detail.${String(rawValue)}`);
  }
  if (entry.key === "targetSize") {
    return t("modes.customizer.targetSizeValue", { size: rawValue });
  }
  if (entry.key === "fontScale") {
    return t("modes.customizer.fontScaleValue", {
      percent: Math.round(Number(rawValue) * 100),
    });
  }
  if (entry.key === "lineHeightScale") {
    return t("modes.customizer.lineHeightValue", { value: rawValue });
  }
  return rawValue
    ? t("modes.diff.bool.on")
    : t("modes.diff.bool.off");
}

export function ModeDiffPreview({
  entries,
  isDark,
  isRTL,
  testID = "modes-diff-preview",
}: {
  entries: ModeDiffEntry[];
  isDark: boolean;
  isRTL: boolean;
  testID?: string;
}) {
  const { t } = useTranslation();
  const palette = getModePalette(isDark);
  const textAlign = isRTL ? "right" : "left";
  const hasChanges = entries.length > 0;
  return (
    <View
      testID={testID}
      style={{
        backgroundColor: palette.card,
        borderColor: palette.border,
        borderWidth: 1,
        borderRadius: 12,
        padding: 16,
        gap: 8,
      }}
    >
      <Text
        style={{ color: palette.text, fontWeight: "700", textAlign }}
        accessibilityRole="header"
      >
        {t("modes.diff.title")}
      </Text>
      {hasChanges ? (
        <>
          <Text style={{ color: palette.muted, textAlign }}>
            {t("modes.diff.changedSummary", { count: entries.length })}
          </Text>
          {entries.map((entry, index) => (
            <Text
              key={entry.key}
              testID={`${testID}-item-${entry.key}`}
              style={{ color: palette.text, textAlign }}
            >
              {t("modes.diff.item", {
                label: t(`modes.diff.keys.${entry.key}`),
                before: formatDiffValue(entry, entry.before, t),
                after: formatDiffValue(entry, entry.after, t),
              })}
            </Text>
          ))}
        </>
      ) : (
        <Text testID={`${testID}-empty`} style={{ color: palette.muted, textAlign }}>
          {t("modes.diff.noChanges")}
        </Text>
      )}
      <Text style={{ color: palette.muted, textAlign, fontSize: 12 }}>
        {t("modes.diff.compareNote")}
      </Text>
    </View>
  );
}
