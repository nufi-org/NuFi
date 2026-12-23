import { _queryClient } from "@/src/query/QueryProvider";
import {
  getUnifiedWidgetRegistry,
  type CustomizableWidget,
} from "@/src/screens/customization/builtInRegistry";
import Storage from "@/src/storage";
import { useAuthStore } from "@/src/store/authStore";
import { useCustomizationStore } from "@/src/store/customizationStore";
import {
  router,
  useFocusEffect,
  useLocalSearchParams,
  type Href,
} from "expo-router";
import { useColorScheme } from "nativewind";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { I18nManager } from "react-native";
import type { ProfileNavigationTarget } from "./components/ProfileItemRow";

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
      ? (state.draftLayouts?.profile ?? state.layouts.profile ?? [])
      : (state.layouts.profile ?? []),
  );
  const removeItem = useCustomizationStore((state) => state.removeItem);

  const isGuest = Storage.getItem("IS_GUEST") === "true";

  const [widgets, setWidgets] = useState<CustomizableWidget[]>([]);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const isMountedRef = useRef(true);
  const isLoggingOutRef = useRef(false);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      isLoggingOutRef.current = false;
      if (isMountedRef.current) {
        setIsLoggingOut(false);
      }

      void getUnifiedWidgetRegistry("profile").then(
        (loaded) => {
          if (active && isMountedRef.current) {
            setWidgets(loaded);
          }
        },
        () => undefined,
      );

      return () => {
        active = false;
      };
    }, []),
  );

  const orderedLayout = useMemo(
    () =>
      layout
        .filter((item) => item.visible)
        .sort((left, right) => left.order - right.order),
    [layout],
  );

  const firstSettingIndex = useMemo(
    () =>
      orderedLayout.findIndex(
        (item) => item.widgetId !== "profile_summary.details",
      ),
    [orderedLayout],
  );

  const widgetsById = useMemo(() => {
    const map = new Map<string, CustomizableWidget>();
    for (const widget of widgets) {
      map.set(widget.id, widget);
    }
    return map;
  }, [widgets]);

  const logout = useCallback(() => {
    if (isLoggingOutRef.current) return;

    isLoggingOutRef.current = true;
    if (isMountedRef.current) {
      setIsLoggingOut(true);
    }

    try {
      const guestSession = Storage.getItem("IS_GUEST") === "true";
      Storage.removeItem("TOKEN");
      Storage.removeItem("USER");
      deleteToken();
      _queryClient.removeQueries({ queryKey: ["me"] });

      if (guestSession) {
        Storage.removeItem("IS_GUEST");
        Storage.removeItem("ONBOARDING_COMPLETED");
        router.replace("/onboarding");
        return;
      }

      router.replace("/login");
    } catch (error) {
      isLoggingOutRef.current = false;
      if (isMountedRef.current) {
        setIsLoggingOut(false);
      }
      throw error;
    }
  }, [deleteToken]);

  const handleToggleDarkMode = useCallback(
    (nextValue: boolean) => {
      const nextScheme = nextValue ? "dark" : "light";
      setColorScheme(nextScheme);
      Storage.setItem("COLOR_SCHEME", nextScheme);
    },
    [setColorScheme],
  );

  const handleNavigate = useCallback(
    (target: ProfileNavigationTarget | Href) => {
      router.push(target as Href);
    },
    [],
  );

  const handleStartLocally = useCallback(() => {
    router.replace("/onboarding");
  }, []);

  const handleHideAddon = useCallback(
    (instanceId: string) => {
      removeItem("profile", instanceId);
    },
    [removeItem],
  );

  return {
    isRTL,
    isDark,
    isGuest,
    isLoggingOut,
    chevronIcon,
    widgets,
    widgetsById,
    orderedLayout,
    firstSettingIndex,
    logout,
    handleToggleDarkMode,
    handleNavigate,
    handleStartLocally,
    handleHideAddon,
  };
};
