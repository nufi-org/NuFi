import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";
import type { ModeTokens } from "@/src/modes/types";
import { getModePalette } from "./modeTheme";

const controlSize = (tokens: ModeTokens) => Math.max(44, tokens.targetSize);

type Option = { value: string; label: string };

export function SegmentedRow({
  label,
  options,
  value,
  onChange,
  tokens,
  testPrefix,
}: {
  label: string;
  options: Option[];
  value: string;
  onChange: (next: string) => void;
  tokens: ModeTokens;
  testPrefix: string;
}) {
  const palette = getModePalette(tokens.isDark);
  const textAlign = tokens.isRTL ? "right" : "left";
  const size = controlSize(tokens);
  return (
    <View style={{ gap: 8 }}>
      <Text style={{ color: palette.text, fontWeight: "600", textAlign }}>
        {label}
      </Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {options.map((option) => {
          const selected = option.value === value;
          return (
            <Pressable
              key={option.value}
              testID={`${testPrefix}-${option.value}`}
              accessible
              accessibilityRole="button"
              accessibilityLabel={option.label}
              accessibilityState={{ selected }}
              aria-selected={selected}
              onPress={() => onChange(option.value)}
              style={{
                minHeight: size,
                minWidth: size,
                paddingHorizontal: 14,
                borderRadius: 10,
                borderWidth: 1,
                borderColor: selected ? palette.accent : palette.border,
                backgroundColor: selected ? palette.accentSoft : palette.card,
                alignItems: "center",
                justifyContent: "center",
                flexDirection: "row",
                gap: 6,
              }}
            >
              {selected ? (
                <Ionicons name="checkmark" size={18} color={palette.accent} />
              ) : null}
              <Text
                style={{
                  color: selected ? palette.accent : palette.text,
                  fontWeight: selected ? "700" : "500",
                }}
              >
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function StepperRow({
  label,
  value,
  onDecrease,
  onIncrease,
  canDecrease = true,
  canIncrease = true,
  tokens,
  testPrefix,
}: {
  label: string;
  value: string;
  onDecrease: () => void;
  onIncrease: () => void;
  canDecrease?: boolean;
  canIncrease?: boolean;
  tokens: ModeTokens;
  testPrefix: string;
}) {
  const { t } = useTranslation();
  const palette = getModePalette(tokens.isDark);
  const textAlign = tokens.isRTL ? "right" : "left";
  const size = controlSize(tokens);
  return (
    <View style={{ gap: 8 }}>
      <Text style={{ color: palette.text, fontWeight: "600", textAlign }}>
        {label}
      </Text>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
        }}
      >
        <Pressable
          testID={`${testPrefix}-decrease`}
          accessible
          accessibilityRole="button"
          accessibilityLabel={t("modes.actions.decrease", { label })}
          accessibilityState={{ disabled: !canDecrease }}
          disabled={!canDecrease}
          onPress={onDecrease}
          style={{
            width: size,
            height: size,
            borderRadius: 10,
            borderWidth: 1,
            borderColor: palette.border,
            alignItems: "center",
            justifyContent: "center",
            opacity: canDecrease ? 1 : 0.4,
            backgroundColor: palette.card,
          }}
        >
          <Ionicons name="remove" size={22} color={palette.text} />
        </Pressable>
        <Text
          testID={`${testPrefix}-value`}
          style={{ color: palette.text, fontWeight: "700", fontSize: 16 }}
        >
          {value}
        </Text>
        <Pressable
          testID={`${testPrefix}-increase`}
          accessible
          accessibilityRole="button"
          accessibilityLabel={t("modes.actions.increase", { label })}
          accessibilityState={{ disabled: !canIncrease }}
          disabled={!canIncrease}
          onPress={onIncrease}
          style={{
            width: size,
            height: size,
            borderRadius: 10,
            borderWidth: 1,
            borderColor: palette.border,
            alignItems: "center",
            justifyContent: "center",
            opacity: canIncrease ? 1 : 0.4,
            backgroundColor: palette.card,
          }}
        >
          <Ionicons name="add" size={22} color={palette.text} />
        </Pressable>
      </View>
    </View>
  );
}

export function ToggleRow({
  label,
  hint,
  value,
  onToggle,
  disabled = false,
  tokens,
  testID,
}: {
  label: string;
  hint?: string;
  value: boolean;
  onToggle: (next: boolean) => void;
  disabled?: boolean;
  tokens: ModeTokens;
  testID: string;
}) {
  const palette = getModePalette(tokens.isDark);
  const textAlign = tokens.isRTL ? "right" : "left";
  const size = controlSize(tokens);
  return (
    <Pressable
      testID={testID}
      accessible
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ checked: value, disabled }}
      aria-checked={value}
      disabled={disabled}
      onPress={() => onToggle(!value)}
      style={{
        minHeight: size,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
        opacity: disabled ? 0.55 : 1,
      }}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ color: palette.text, fontWeight: "600", textAlign }}>
          {label}
        </Text>
        {hint ? (
          <Text style={{ color: palette.muted, fontSize: 12, textAlign }}>
            {hint}
          </Text>
        ) : null}
      </View>
      <View
        style={{
          width: 46,
          height: 26,
          borderRadius: 13,
          padding: 2,
          backgroundColor: value ? palette.accent : palette.border,
          alignItems: value ? "flex-end" : "flex-start",
        }}
      >
        <View
          style={{
            width: 22,
            height: 22,
            borderRadius: 11,
            backgroundColor: "#ffffff",
          }}
        />
      </View>
    </Pressable>
  );
}
