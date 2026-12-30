import { legacyVaultStorage } from "@/src/storage";
import { useAuthStore } from "@/src/store/authStore";
import { initializeSecureUserVault } from "@/src/storage/secureUserVault";
import { useEffect, useState, type PropsWithChildren } from "react";
import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { AppShellSkeleton } from "./shared/AppShellSkeleton";

const SecureUserVaultGate = ({ children }: PropsWithChildren) => {
  const { t } = useTranslation();
  const [status, setStatus] = useState<"loading" | "ready" | "error">(
    "loading",
  );
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    void initializeSecureUserVault(legacyVaultStorage).then(
      () => {
        if (active) {
          useAuthStore.getState().hydrateToken();
          setStatus("ready");
        }
      },
      () => {
        if (active) setStatus("error");
      },
    );
    return () => {
      active = false;
    };
  }, [retry]);

  if (status === "error") {
    return (
      <View className="flex-1 items-center justify-center bg-white p-8 dark:bg-zinc-900">
        <Text className="mb-4 text-center text-base text-black dark:text-white">
          {t("secureVault.unavailable")}
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => setRetry((currentRetry) => currentRetry + 1)}
        >
          <Text className="font-semibold text-emerald-700 dark:text-lime-400">
            {t("secureVault.retry")}
          </Text>
        </Pressable>
      </View>
    );
  }
  if (status !== "ready") return <AppShellSkeleton />;
  return children;
};

export default SecureUserVaultGate;
