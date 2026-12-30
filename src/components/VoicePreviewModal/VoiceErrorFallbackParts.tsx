import React from "react";
import { Text, TouchableOpacity, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { localizeFoodDisplayName } from "@/src/utils/usdaDatabase";
import type { VoiceParsedAlternative } from "@/src/utils/voiceMealParser";

export const VoiceErrorHeader = ({
  title,
  errorMessage,
  iconName,
  isPermissionDenied,
}: {
  title: string;
  errorMessage?: string;
  iconName: keyof typeof Ionicons.glyphMap;
  isPermissionDenied: boolean;
}) => {
  const { t } = useTranslation();
  return (
    <>
      <View className="mb-3 h-14 w-14 items-center justify-center rounded-full bg-amber-100 dark:bg-amber-950/60">
        <Ionicons name={iconName} size={28} color="#d97706" />
      </View>
      <Text className="text-center text-base font-bold text-slate-900 dark:text-zinc-100">
        {title}
      </Text>
      <Text className="mt-1.5 text-center text-sm text-slate-600 dark:text-zinc-300">
        {errorMessage || t("voice.noMatchesMessage")}
      </Text>
      {isPermissionDenied ? (
        <Text
          testID="voice-permission-hint"
          className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-center text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
        >
          {t("voice.permissionHint")}
        </Text>
      ) : null}
    </>
  );
};

export const VoiceErrorTranscript = ({
  spokenText,
  textAlign,
}: {
  spokenText: string;
  textAlign: "left" | "right";
}) => {
  if (!spokenText) return null;
  return (
    <View className="mt-3 w-full rounded-2xl bg-slate-100 px-3.5 py-2.5 dark:bg-zinc-800">
      <Text
        testID="voice-error-transcript"
        className="text-sm font-medium text-slate-800 dark:text-zinc-100"
        style={{ textAlign }}
      >
        {spokenText}
      </Text>
    </View>
  );
};

export const VoiceErrorUnmatchedSegments = ({
  segments,
}: {
  segments: string[];
}) => {
  if (segments.length === 0) return null;
  return (
    <View className="mt-2.5 w-full flex-row flex-wrap gap-1.5">
      {segments.map((seg, i) => (
        <View
          key={`${seg}-${i}`}
          className="rounded-xl bg-amber-100 px-2.5 py-1 dark:bg-amber-900/50"
        >
          <Text className="text-xs font-medium text-amber-800 dark:text-amber-200">
            {seg}
          </Text>
        </View>
      ))}
    </View>
  );
};

export const VoiceErrorAlternatives = ({
  allAlternatives,
  textAlign,
  onSelectAlternative,
  onSkipPreview,
}: {
  allAlternatives: { itemIndex: number; alt: VoiceParsedAlternative }[];
  textAlign: "left" | "right";
  onSelectAlternative: (index: number, alt: VoiceParsedAlternative) => void;
  onSkipPreview: (openEditor?: boolean) => void;
}) => {
  const { t, i18n } = useTranslation();
  if (allAlternatives.length === 0) return null;
  return (
    <View className="mt-3 w-full">
      <Text
        className="mb-1.5 text-xs font-semibold text-slate-600 dark:text-zinc-300"
        style={{ textAlign }}
      >
        {t("voice.alternativesTitle")}
      </Text>
      <View className="flex-row flex-wrap gap-1.5">
        {allAlternatives.map(({ itemIndex, alt }) => (
          <TouchableOpacity
            key={alt.id}
            accessibilityRole="button"
            onPress={() => {
              onSelectAlternative(itemIndex, alt);
              onSkipPreview(false);
            }}
            className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 dark:border-zinc-700 dark:bg-zinc-800"
          >
            <Text className="text-xs font-semibold text-slate-800 dark:text-zinc-100">
              {localizeFoodDisplayName(alt, i18n.language)}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
};

const resolvePrimaryActionIcon = ({
  shouldOpenSettings,
  isPermissionDenied,
}: {
  shouldOpenSettings: boolean;
  isPermissionDenied: boolean;
}): keyof typeof Ionicons.glyphMap => {
  if (shouldOpenSettings) return "settings-outline";
  if (isPermissionDenied) return "mic";
  return "refresh";
};

const resolvePrimaryActionLabel = ({
  t,
  shouldOpenSettings,
  isPermissionDenied,
}: {
  t: ReturnType<typeof useTranslation>["t"];
  shouldOpenSettings: boolean;
  isPermissionDenied: boolean;
}): string => {
  if (shouldOpenSettings) return t("voice.openSettings");
  if (isPermissionDenied) return t("voice.requestPermission");
  return t("voice.retry");
};

export const VoiceErrorActionButtons = ({
  shouldOpenSettings,
  isPermissionDenied,
  onPrimaryAction,
  onManualSearch,
  onOpenTextInput,
  onCancel,
}: {
  shouldOpenSettings: boolean;
  isPermissionDenied: boolean;
  onPrimaryAction: () => void;
  onManualSearch: () => void;
  onOpenTextInput?: () => void;
  onCancel: () => void;
}) => {
  const { t } = useTranslation();
  const primaryIcon = resolvePrimaryActionIcon({
    shouldOpenSettings,
    isPermissionDenied,
  });
  const primaryLabel = resolvePrimaryActionLabel({
    t,
    shouldOpenSettings,
    isPermissionDenied,
  });
  return (
    <View className="mt-5 w-full gap-2">
      <View className="flex-row gap-2">
        <TouchableOpacity
          testID="voice-retry-btn"
          accessibilityRole="button"
          onPress={onPrimaryAction}
          className="flex-1 flex-row items-center justify-center gap-1.5 rounded-2xl bg-blue-600 py-3"
        >
          <Ionicons name={primaryIcon} size={16} color="#fff" />
          <Text className="text-sm font-bold text-white">{primaryLabel}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          testID="voice-manual-search-btn"
          accessibilityRole="button"
          onPress={onManualSearch}
          className="flex-1 flex-row items-center justify-center gap-1.5 rounded-2xl bg-emerald-600 py-3"
        >
          <Ionicons name="search" size={16} color="#fff" />
          <Text className="text-sm font-bold text-white">
            {t("voice.manualSelect")}
          </Text>
        </TouchableOpacity>
      </View>
      {onOpenTextInput ? (
        <TouchableOpacity
          testID="voice-type-quietly-btn"
          accessibilityRole="button"
          onPress={onOpenTextInput}
          className="flex-row items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-white py-2.5 dark:border-zinc-700 dark:bg-zinc-800"
        >
          <Ionicons name="create-outline" size={16} color="#059669" />
          <Text className="text-sm font-semibold text-emerald-700 dark:text-emerald-300">
            {t("voice.typeQuietly")}
          </Text>
        </TouchableOpacity>
      ) : null}
      <TouchableOpacity
        testID="voice-error-cancel-btn"
        accessibilityRole="button"
        onPress={onCancel}
        className="items-center rounded-2xl bg-slate-100 py-2.5 dark:bg-zinc-800"
      >
        <Text className="text-sm font-semibold text-slate-700 dark:text-zinc-200">
          {t("voice.cancel")}
        </Text>
      </TouchableOpacity>
    </View>
  );
};
