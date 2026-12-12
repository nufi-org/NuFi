import { translateText } from "@/src/i18n";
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

const WebAlertProvider = ({ children }: PropsWithChildren) => {
  const [queue, setQueue] = useState<AlertRequest[]>([]);

  useEffect(() => {
    if (Platform.OS !== "web") return;
    installWebAlertBridge();
    const listener: AlertListener = (request) => {
      setQueue((prev) => [...prev, request]);
    };
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  const current = queue[0];

  const dismissCurrent = (onPress?: AlertButton["onPress"]) => {
    setQueue((prev) => prev.slice(1));
    if (typeof onPress === "function") {
      onPress();
    }
  };

  const resolvedButtons: AlertButton[] =
    current?.buttons && current.buttons.length > 0
      ? current.buttons
      : [{ text: translateText("OK") }];

  return (
    <>
      {children}
      {Platform.OS === "web" && current ? (
        <Modal
          visible
          transparent
          animationType="fade"
          onRequestClose={() => dismissCurrent()}
        >
          <View className="flex-1 items-center justify-center bg-black/50 p-5">
            <View className="w-full max-w-sm gap-3 rounded-2xl border border-gray-200 bg-white p-5 shadow-xl dark:border-zinc-700 dark:bg-zinc-900">
              {current.title ? (
                <Text className="text-lg font-bold text-gray-900 dark:text-white">
                  {current.title}
                </Text>
              ) : null}
              {current.message ? (
                <Text className="text-sm leading-5 text-gray-700 dark:text-gray-300">
                  {current.message}
                </Text>
              ) : null}
              <View className="mt-2 flex-row flex-wrap justify-end gap-2">
                {resolvedButtons.map((button, index) => {
                  const isDestructive = button.style === "destructive";
                  const isCancel = button.style === "cancel";
                  return (
                    <Pressable
                      key={`${button.text ?? "ok"}-${index}`}
                      accessibilityRole="button"
                      onPress={() => dismissCurrent(button.onPress)}
                      className={`rounded-xl px-4 py-2.5 ${
                        isDestructive
                          ? "bg-red-600"
                          : isCancel
                            ? "bg-gray-100 dark:bg-zinc-800"
                            : "bg-emerald-600"
                      }`}
                    >
                      <Text
                        className={`text-sm font-semibold ${
                          isCancel
                            ? "text-gray-800 dark:text-gray-200"
                            : "text-white"
                        }`}
                      >
                        {button.text ?? translateText("OK")}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </View>
        </Modal>
      ) : null}
    </>
  );
};

export default WebAlertProvider;
