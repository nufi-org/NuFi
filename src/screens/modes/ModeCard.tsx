import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";
import { resolveModeConfig } from "@/src/modes/resolveMode";
import type { ModeId, ModeTokens, PersistedModesState } from "@/src/modes/types";
import { getModePalette } from "./modeTheme";

function ModeCardTags({
  state,
  modeId,
  tokens,
}: {
  state: PersistedModesState;
  modeId: ModeId;
  tokens: ModeTokens;
}) {
  const { t } = useTranslation();
  const palette = getModePalette(tokens.isDark);
  const previewState = { ...state, modeId };
  const { config } = resolveModeConfig(previewState);
  const tags = [
    t(`modes.tags.density.${config.density}`),
    t(`modes.tags.detail.${config.detailLevel}`),
    t(`modes.tags.motion.${config.reducedMotion ? "reduced" : "standard"}`),
    t("modes.customizer.targetSizeValue", { size: Math.round(config.targetSize) }),
  ];
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
      {tags.map((tag) => (
        <View
          key={tag}
          style={{
            backgroundColor: palette.chip,
            borderRadius: 999,
            paddingHorizontal: 8,
            paddingVertical: 3,
          }}
        >
          <Text style={{ color: palette.muted, fontSize: 11 }}>{tag}</Text>
        </View>
      ))}
    </View>
  );
}

export function ModeCard({
  modeId,
  state,
  tokens,
  isActive,
  isCustomized,
  onSelect,
}: {
  modeId: ModeId;
  state: PersistedModesState;
  tokens: ModeTokens;
  isActive: boolean;
  isCustomized: boolean;
  onSelect: (modeId: ModeId) => void;
}) {
  const { t } = useTranslation();
  const palette = getModePalette(tokens.isDark);
  const textAlign = tokens.isRTL ? "right" : "left";
  const title = t(`modes.cards.${modeId}.title`);
  const purpose = t(`modes.cards.${modeId}.purpose`);
  const arrowIcon =
    tokens.surfaces.shellWidgets.directionalIcons === "flip" ? "chevron-back" : "chevron-forward";
  const minHeight = Math.max(64, Math.max(44, tokens.targetSize) * 1.25);
  return (
    <Pressable
      testID={`mode-card-${modeId}`}
      accessible
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${purpose}`}
      accessibilityHint={t("modes.modeCardHint", { mode: title })}
      accessibilityState={{ selected: isActive }}
      aria-selected={isActive}
      onPress={() => onSelect(modeId)}
      style={{
        minHeight,
        borderWidth: 1,
        borderColor: isActive ? palette.accent : palette.border,
        backgroundColor: isActive ? palette.cardActive : palette.card,
        borderRadius: 14,
        padding: 14,
        gap: 8,
      }}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
        }}
      >
        <View style={{ flex: 1, gap: 4 }}>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 8,
            }}
          >
            <Text
              style={{ color: palette.text, fontSize: 16, fontWeight: "700", textAlign }}
            >
              {title}
            </Text>
            {isCustomized ? (
              <View
                testID={`mode-card-${modeId}-customized`}
                style={{
                  backgroundColor: palette.accentSoft,
                  borderRadius: 999,
                  paddingHorizontal: 8,
                  paddingVertical: 2,
                }}
              >
                <Text
                  style={{
                    color: palette.accent,
                    fontSize: 11,
                    fontWeight: "700",
                  }}
                >
                  {t("modes.customizedBadge")}
                </Text>
              </View>
            ) : null}
          </View>
          <Text style={{ color: palette.muted, textAlign }}>{purpose}</Text>
        </View>
        {isActive ? (
          <Ionicons
            testID={`mode-card-${modeId}-active`}
            name="checkmark-circle"
            size={24}
            color={palette.accent}
          />
        ) : (
          <Ionicons
            name={arrowIcon}
            size={20}
            color={palette.muted}
          />
        )}
      </View>
      <ModeCardTags state={state} modeId={modeId} tokens={tokens} />
      {isActive ? (
        <Text
          style={{ color: palette.accent, fontWeight: "700", textAlign }}
        >
          {t("modes.actions.active")}
        </Text>
      ) : null}
    </Pressable>
  );
}
