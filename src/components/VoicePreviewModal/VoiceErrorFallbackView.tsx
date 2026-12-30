import React from "react";
import { Linking, Platform, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import type { VoiceParsedAlternative } from "@/src/utils/voiceMealParser";
import type { VoiceErrorKind } from "@/src/hooks/useVoiceFoodInput";
import {
  VoiceErrorActionButtons,
  VoiceErrorAlternatives,
  VoiceErrorHeader,
  VoiceErrorTranscript,
  VoiceErrorUnmatchedSegments,
} from "./VoiceErrorFallbackParts";

const resolveErrorTitleKey = (errorKind?: VoiceErrorKind | null): string => {
  if (errorKind === "no_matches") return "voice.unmatchedTitle";
  if (errorKind === "permission_denied") return "voice.permissionTitle";
  if (errorKind === "no_mic_found") return "voice.noMicFoundTitle";
  return "voice.errorTitle";
};

const resolveErrorIconName = (
  errorKind?: VoiceErrorKind | null,
): keyof typeof Ionicons.glyphMap => {
  if (errorKind === "no_matches") return "search-outline";
  if (errorKind === "permission_denied") return "mic-off-outline";
  if (errorKind === "no_mic_found") return "mic-off-outline";
  return "alert-circle-outline";
};

const resolveShouldOpenSettings = (
  errorKind: VoiceErrorKind | null | undefined,
  permissionCanAskAgain: boolean,
): boolean => {
  if (errorKind !== "permission_denied") return false;
  if (Platform.OS === "web") return false;
  return !permissionCanAskAgain;
};

export const VoiceErrorFallbackView = ({
  errorKind,
  errorMessage,
  permissionCanAskAgain = true,
  spokenText,
  unmatchedSegments,
  allAlternatives,
  textAlign,
  onSelectAlternative,
  onSkipPreview,
  onRetry,
  onManualSearch,
  onCancel,
  onOpenTextInput,
}: {
  errorKind?: VoiceErrorKind | null;
  errorMessage?: string;
  permissionCanAskAgain?: boolean;
  spokenText: string;
  unmatchedSegments: string[];
  allAlternatives: { itemIndex: number; alt: VoiceParsedAlternative }[];
  textAlign: "left" | "right";
  onSelectAlternative: (index: number, alt: VoiceParsedAlternative) => void;
  onSkipPreview: (openEditor?: boolean) => void;
  onRetry: () => void;
  onManualSearch: () => void;
  onCancel: () => void;
  onOpenTextInput?: () => void;
}) => {
  const { t } = useTranslation();
  const isPermissionDenied = errorKind === "permission_denied";
  const shouldOpenSettings = resolveShouldOpenSettings(
    errorKind,
    permissionCanAskAgain,
  );
  const title = t(resolveErrorTitleKey(errorKind));
  const iconName = resolveErrorIconName(errorKind);

  const handlePrimaryAction = () => {
    if (shouldOpenSettings) {
      void Linking.openSettings();
      return;
    }
    onRetry();
  };

  return (
    <View
      testID="voice-state-error-fallback"
      accessibilityLiveRegion="assertive"
      className="items-center py-1"
    >
      <VoiceErrorHeader
        title={title}
        errorMessage={errorMessage}
        iconName={iconName}
        isPermissionDenied={isPermissionDenied}
      />
      <VoiceErrorTranscript spokenText={spokenText} textAlign={textAlign} />
      <VoiceErrorUnmatchedSegments segments={unmatchedSegments} />
      <VoiceErrorAlternatives
        allAlternatives={allAlternatives}
        textAlign={textAlign}
        onSelectAlternative={onSelectAlternative}
        onSkipPreview={onSkipPreview}
      />
      <VoiceErrorActionButtons
        shouldOpenSettings={shouldOpenSettings}
        isPermissionDenied={isPermissionDenied}
        onPrimaryAction={handlePrimaryAction}
        onManualSearch={onManualSearch}
        onOpenTextInput={onOpenTextInput}
        onCancel={onCancel}
      />
    </View>
  );
};
