import Storage from "@/src/storage";
import { useAuthStore } from "@/src/store/authStore";
import { EMPTY_LAYOUT, useCustomizationStore } from "@/src/store/customizationStore";
import { useLocalSearchParams } from "expo-router";
import { useColorScheme } from "nativewind";
import { useTranslation } from "react-i18next";
import { I18nManager } from "react-native";
import {
  useProfileLayoutModels,
  useProfileLogoutAction,
  useProfileRegistryState,
  useProfileUtilityActions,
} from "./useProfileActionsParts";

export const useProfileActions = () => {
  const { customize } = useLocalSearchParams<{ customize?: string }>();
  const { colorScheme, setColorScheme } = useColorScheme();
  const { i18n } = useTranslation();
  const currentLanguage = i18n.resolvedLanguage ?? i18n.language;
  const isRTL = i18n.dir(currentLanguage) === "rtl" || I18nManager.isRTL;
  const chevronIcon: "chevron-back" | "chevron-forward" = isRTL
    ? "chevron-back"
    : "chevron-forward";
  const isDark = colorScheme === "dark";
  const deleteToken = useAuthStore((state) => state.deleteToken);
  const layout = useCustomizationStore((state) =>
    state.isEditing && customize === "1"
      ? (state.draftLayouts?.profile ?? state.layouts.profile ?? EMPTY_LAYOUT)
      : (state.layouts.profile ?? EMPTY_LAYOUT),
  );
  const removeItem = useCustomizationStore((state) => state.removeItem);
  const isGuest = Storage.getItem("IS_GUEST") === "true";
  const registry = useProfileRegistryState();
  const layoutModels = useProfileLayoutModels(layout, registry.widgets);
  const logout = useProfileLogoutAction(registry, deleteToken);
  const utilityActions = useProfileUtilityActions({ setColorScheme, removeItem });
  return {
    isRTL,
    isDark,
    isGuest,
    isLoggingOut: registry.isLoggingOut,
    chevronIcon,
    widgets: registry.widgets,
    widgetsById: layoutModels.widgetsById,
    orderedLayout: layoutModels.orderedLayout,
    firstSettingIndex: layoutModels.firstSettingIndex,
    logout,
    ...utilityActions,
  };
};
