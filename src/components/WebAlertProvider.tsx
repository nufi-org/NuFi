import { translateText } from "@/src/i18n";
import { useModeTokens } from "@/src/modes/useModeTokens";
import { useModalFocusContainment } from "@/src/modes/useModalFocusContainment";
import React, { useEffect, useState, type PropsWithChildren } from "react";
import {
  Alert,
  Modal,
  Platform,
  Pressable,
  Text,
  View,
  type AlertButton,
} from "react-native";

interface AlertRequest {
  title: string;
  message?: string;
  buttons?: AlertButton[];
}

type AlertListener = (request: AlertRequest) => void;

const listeners = new Set<AlertListener>();
let installed = false;

const installWebAlertBridge = () => {
  if (Platform.OS !== "web" || installed) return;
  installed = true;
  Alert.alert = (title, message, buttons) => {
    const request: AlertRequest = {
      title: String(title ?? ""),
      ...(message !== undefined ? { message: String(message) } : {}),
      ...(Array.isArray(buttons) && buttons.length > 0 ? { buttons } : {}),
    };
    listeners.forEach((listener) => listener(request));
  };
};

function resolveAlertButtons(request: AlertRequest | undefined): AlertButton[] {
  const buttons = request?.buttons;
  if (!buttons || buttons.length === 0) return [{ text: translateText("OK") }];
  return buttons;
}

function resolveAlertButtonClass(isDestructive: boolean, isCancel: boolean): string {
  if (isDestructive) return "bg-red-600";
  if (isCancel) return "bg-gray-100 dark:bg-zinc-800";
  return "bg-emerald-600";
}

function WebAlertButton({
  button,
  index,
  onPress,
}: {
  button: AlertButton;
  index: number;
  onPress: (handler?: AlertButton["onPress"]) => void;
}) {
  const tokens = useModeTokens();
  const isDestructive = button.style === "destructive";
  const isCancel = button.style === "cancel";
  const buttonClass = resolveAlertButtonClass(isDestructive, isCancel);
  const textClass = isCancel ? "text-gray-800 dark:text-gray-200" : "text-white";
  return (
    <Pressable
      key={`${button.text ?? "ok"}-${index}`}
      accessibilityRole="button"
      onPress={() => onPress(button.onPress)}
      style={{
        minHeight: Math.max(44, tokens.surfaces.modal.minTargetSize),
        paddingHorizontal: tokens.surfaces.modal.padding,
      }}
      className={`justify-center rounded-xl py-2.5 ${buttonClass}`}
    >
      <Text className={`text-sm font-semibold ${textClass}`}>
        {button.text ?? translateText("OK")}
      </Text>
    </Pressable>
  );
}

function WebAlertDialog({
  request,
  onDismiss,
}: {
  request: AlertRequest;
  onDismiss: (onPress?: AlertButton["onPress"]) => void;
}) {
  const buttons = resolveAlertButtons(request);
  const tokens = useModeTokens();
  useModalFocusContainment(true, "web-alert-dialog", () => onDismiss());
  return (
    <Modal
      visible
      transparent
      animationType={tokens.reducedMotion ? "none" : "fade"}
      onRequestClose={() => onDismiss()}
    >
      <View
        style={{ padding: tokens.surfaces.modal.padding }}
        className="flex-1 items-center justify-center bg-black/50"
      >
        <View
          testID="web-alert-dialog"
          style={{
            padding: tokens.surfaces.modal.padding,
            gap: tokens.surfaces.modal.gap,
            direction: tokens.direction,
          }}
          className="w-full max-w-sm rounded-2xl border border-gray-200 bg-white shadow-xl dark:border-zinc-700 dark:bg-zinc-900"
        >
          {request.title ? (
            <Text className="text-lg font-bold text-gray-900 dark:text-white">{request.title}</Text>
          ) : null}
          {request.message ? (
            <Text className="text-sm leading-5 text-gray-700 dark:text-gray-300">{request.message}</Text>
          ) : null}
          <View className="mt-2 flex-row flex-wrap justify-end gap-2">
            {buttons.map((button, index) => (
              <WebAlertButton key={index} button={button} index={index} onPress={onDismiss} />
            ))}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const WebAlertProvider = ({ children }: PropsWithChildren) => {
  const [queue, setQueue] = useState<AlertRequest[]>([]);
  useEffect(() => {
    if (Platform.OS !== "web") return;
    installWebAlertBridge();
    const listener: AlertListener = (request) => setQueue((prev) => [...prev, request]);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);
  const current = queue[0];
  const dismissCurrent = (onPress?: AlertButton["onPress"]) => {
    setQueue((prev) => prev.slice(1));
    if (typeof onPress === "function") onPress();
  };
  return (
    <>
      {children}
      {Platform.OS === "web" && current ? (
        <WebAlertDialog request={current} onDismiss={dismissCurrent} />
      ) : null}
    </>
  );
};

export default WebAlertProvider;
