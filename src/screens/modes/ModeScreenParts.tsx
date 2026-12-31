import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";
import { getModePalette } from "./modeTheme";

type ModePalette = ReturnType<typeof getModePalette>;
type TextAlign = "left" | "right";

export function ModeScreenHeading({
  palette,
  textAlign,
  activeModeLabel,
  isActiveCustomized,
}: {
  palette: ModePalette;
  textAlign: TextAlign;
  activeModeLabel: string;
  isActiveCustomized: boolean;
}) {
  const { t } = useTranslation();
  return (
    <>
      <Text
        accessibilityRole="header"
        style={{ color: palette.text, fontSize: 24, fontWeight: "800", textAlign }}
      >
        {t("modes.headerTitle")}
      </Text>
      <Text style={{ color: palette.text, fontSize: 18, fontWeight: "700", textAlign }}>
        {t("modes.heroTitle")}
      </Text>
      <Text style={{ color: palette.muted, textAlign }}>
        {t("modes.heroSubtitle")}
      </Text>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 8,
        }}
      >
        <View
          testID="modes-active-pill"
          style={{
            backgroundColor: palette.accentSoft,
            borderRadius: 999,
            paddingHorizontal: 12,
            paddingVertical: 6,
          }}
        >
          <Text style={{ color: palette.accent, fontWeight: "700" }}>
            {t("modes.activeModeValue", { mode: activeModeLabel })}
          </Text>
        </View>
        {isActiveCustomized ? (
          <View
            testID="modes-customized-badge"
            style={{
              backgroundColor: palette.chip,
              borderRadius: 999,
              paddingHorizontal: 10,
              paddingVertical: 5,
              borderWidth: 1,
              borderColor: palette.accent,
            }}
          >
            <Text style={{ color: palette.accent, fontWeight: "700", fontSize: 12 }}>
              {t("modes.customizedBadge")}
            </Text>
          </View>
        ) : null}
      </View>
      {isActiveCustomized ? (
        <Text style={{ color: palette.muted, fontSize: 12, textAlign }}>
          {t("modes.customizedHint")}
        </Text>
      ) : null}
    </>
  );
}

export function ModePrecedenceCard({
  palette,
  textAlign,
}: {
  palette: ModePalette;
  textAlign: TextAlign;
}) {
  const { t } = useTranslation();
  return (
    <View
      style={{
        backgroundColor: palette.card,
        borderColor: palette.border,
        borderWidth: 1,
        borderRadius: 12,
        padding: 12,
        gap: 4,
      }}
    >
      <Text style={{ color: palette.text, fontWeight: "700", textAlign }}>
        {t("modes.precedenceTitle")}
      </Text>
      <Text style={{ color: palette.muted, fontSize: 12, textAlign }}>
        {t("modes.precedenceBody")}
      </Text>
    </View>
  );
}

export function ModeResetActions({
  palette,
  size,
  canResetActive,
  hasStoredOverrides,
  onResetActive,
  onResetAll,
}: {
  palette: ModePalette;
  size: number;
  canResetActive: boolean;
  hasStoredOverrides: boolean;
  onResetActive: () => void;
  onResetAll: () => void;
}) {
  const { t } = useTranslation();
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
      <Pressable
        testID="modes-reset-active"
        accessible
        accessibilityRole="button"
        accessibilityLabel={t("modes.actions.resetMode")}
        accessibilityState={{ disabled: !canResetActive }}
        disabled={!canResetActive}
        onPress={onResetActive}
        style={{
          minHeight: size,
          paddingHorizontal: 14,
          borderRadius: 10,
          borderWidth: 1,
          borderColor: palette.border,
          backgroundColor: palette.card,
          alignItems: "center",
          justifyContent: "center",
          flexDirection: "row",
          gap: 6,
          opacity: canResetActive ? 1 : 0.5,
        }}
      >
        <Ionicons name="refresh-outline" size={18} color={palette.text} />
        <Text style={{ color: palette.text, fontWeight: "600" }}>
          {t("modes.actions.resetMode")}
        </Text>
      </Pressable>
      {hasStoredOverrides ? (
        <Pressable
          testID="modes-reset-all"
          accessible
          accessibilityRole="button"
          accessibilityLabel={t("modes.actions.resetAll")}
          onPress={onResetAll}
          style={{
            minHeight: size,
            paddingHorizontal: 14,
            borderRadius: 10,
            borderWidth: 1,
            borderColor: palette.border,
            backgroundColor: palette.card,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text style={{ color: palette.text, fontWeight: "600" }}>
            {t("modes.actions.resetAll")}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function ModeMedicalDisclaimer({
  palette,
  textAlign,
}: {
  palette: ModePalette;
  textAlign: TextAlign;
}) {
  const { t } = useTranslation();
  return (
    <View
      testID="modes-medical-disclaimer"
      style={{
        backgroundColor: palette.warningBg,
        borderColor: palette.warningBorder,
        borderWidth: 1,
        borderRadius: 12,
        padding: 12,
        gap: 6,
      }}
    >
      <Text style={{ color: palette.warningText, fontWeight: "700", textAlign }}>
        {t("modes.medicalDisclaimerTitle")}
      </Text>
      <Text style={{ color: palette.warningText, textAlign }}>
        {t("modes.medicalDisclaimer")}
      </Text>
      <Text style={{ color: palette.warningText, fontSize: 12, textAlign }}>
        {t("modes.medicalFloorsNote")}
      </Text>
      <Text style={{ color: palette.warningText, fontSize: 12, textAlign }}>
        {t("modes.safetyFloorsLocked")}
      </Text>
    </View>
  );
}

export function ModeCustomizeToggle({
  palette,
  size,
  showCustomizer,
  onToggle,
}: {
  palette: ModePalette;
  size: number;
  showCustomizer: boolean;
  onToggle: () => void;
}) {
  const { t } = useTranslation();
  const label = showCustomizer
    ? t("modes.actions.hideCustomize")
    : t("modes.actions.customize");
  return (
    <Pressable
      testID="modes-customize-toggle"
      accessible
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ expanded: showCustomizer }}
      aria-expanded={showCustomizer}
      onPress={onToggle}
      style={{
        minHeight: size,
        paddingHorizontal: 16,
        borderRadius: 10,
        backgroundColor: palette.accent,
        alignItems: "center",
        justifyContent: "center",
        flexDirection: "row",
        gap: 8,
      }}
    >
      <Ionicons
        name={showCustomizer ? "chevron-up" : "chevron-down"}
        size={20}
        color={palette.accentText}
      />
      <Text style={{ color: palette.accentText, fontWeight: "700" }}>
        {label}
      </Text>
    </Pressable>
  );
}
