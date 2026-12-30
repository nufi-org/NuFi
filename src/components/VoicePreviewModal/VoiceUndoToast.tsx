import React from "react";
import { Platform, Text, TouchableOpacity, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { VoiceUndoState } from "@/src/hooks/useVoiceFoodInput";

interface VoiceUndoToastProps {
  undoState: VoiceUndoState | null;
  onUndo: () => void;
  onDismiss: () => void;
}

export const VoiceUndoToast: React.FC<VoiceUndoToastProps> = ({
  undoState,
  onUndo,
  onDismiss,
}) => {
  const { t, i18n } = useTranslation();
  const insets = useSafeAreaInsets();
  const isRTL = i18n.dir() === "rtl";

  if (!undoState) return null;

  const isUndone = undoState.status === "undone";

  const toastContent = (
    <View
      testID="voice-undo-toast"
      className="flex-row items-center justify-between rounded-2xl bg-slate-900 px-4 py-3 dark:bg-zinc-100"
      style={{
        bottom: Math.max(insets.bottom + 76, 84),
        left: 16,
        right: 16,
        zIndex: 9999,
        direction: isRTL ? "rtl" : "ltr",
        ...Platform.select({
          web: {
            position: "fixed" as "absolute",
            maxWidth: 420,
            marginLeft: "auto",
            marginRight: "auto",
            boxShadow: "0 12px 32px rgba(0, 0, 0, 0.28)",
          },
          default: {
            position: "absolute",
            minWidth: 280,
            elevation: 12,
          },
        }),
      }}
    >
      <View className="flex-1 flex-row items-center gap-2">
        <Ionicons
          name={isUndone ? "checkmark-done-outline" : "checkmark-circle"}
          size={20}
          color={isUndone ? "#94a3b8" : "#10b981"}
        />
        <Text className="flex-1 text-sm font-semibold text-white dark:text-slate-900">
          {isUndone
            ? t("voice.undoneToast")
            : t("voice.savedToast", { count: undoState.itemCount })}
        </Text>
      </View>

      <View className="flex-row items-center gap-2">
        {!isUndone ? (
          <TouchableOpacity
            testID="voice-undo-btn"
            onPress={onUndo}
            className="rounded-xl bg-emerald-500 px-3 py-1.5"
          >
            <Text className="text-xs font-bold text-white">
              {t("voice.undo")}
            </Text>
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity
          testID="voice-undo-dismiss-btn"
          onPress={onDismiss}
          accessibilityLabel={t("voice.cancel")}
          className="p-1"
        >
          <Ionicons name="close" size={16} color="#94a3b8" />
        </TouchableOpacity>
      </View>
    </View>
  );

  if (Platform.OS === "web" && typeof document !== "undefined") {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const reactDom = require("react-dom") as {
      createPortal: (node: React.ReactNode, container: Element) => React.ReactNode;
    };
    return <>{reactDom.createPortal(toastContent, document.body)}</>;
  }

  return toastContent;
};
