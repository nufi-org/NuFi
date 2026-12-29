import { _queryClient } from "@/src/query/QueryProvider";
import {
  getUnifiedWidgetRegistry,
  type CustomizableWidget,
} from "@/src/screens/customization/builtInRegistry";
import Storage from "@/src/storage";
import {
  router,
  useFocusEffect,
  type Href,
} from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { LayoutItem } from "@/src/store/customizationStore";
import type { ProfileNavigationTarget } from "./components/ProfileItemRow";

export function useProfileRegistryState() {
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
      if (isMountedRef.current) setIsLoggingOut(false);
      void getUnifiedWidgetRegistry("profile").then(
        (loaded) => {
          if (active && isMountedRef.current) setWidgets(loaded);
        },
        () => undefined,
      );
      return () => {
        active = false;
      };
    }, []),
  );
  return { widgets, isLoggingOut, setIsLoggingOut, isMountedRef, isLoggingOutRef };
}

type ProfileRegistryState = ReturnType<typeof useProfileRegistryState>;

export function useProfileLogoutAction(
  state: ProfileRegistryState,
  deleteToken: () => void,
) {
  const { isMountedRef, isLoggingOutRef, setIsLoggingOut } = state;
  return useCallback(() => {
    if (isLoggingOutRef.current) return;
    isLoggingOutRef.current = true;
    if (isMountedRef.current) setIsLoggingOut(true);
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
      if (isMountedRef.current) setIsLoggingOut(false);
      throw error;
    }
  }, [deleteToken, isLoggingOutRef, isMountedRef, setIsLoggingOut]);
}

export function useProfileLayoutModels(
  layout: LayoutItem[],
  widgets: CustomizableWidget[],
) {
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
    for (const widget of widgets) map.set(widget.id, widget);
    return map;
  }, [widgets]);
  return { orderedLayout, firstSettingIndex, widgetsById };
}

export function useProfileUtilityActions(params: {
  setColorScheme: (scheme: "dark" | "light") => void;
  removeItem: (screenId: string, itemId: string) => void;
}) {
  const { setColorScheme, removeItem } = params;
  const handleToggleDarkMode = useCallback(
    (nextValue: boolean) => {
      const nextScheme = nextValue ? "dark" : "light";
      setColorScheme(nextScheme);
      Storage.setItem("COLOR_SCHEME", nextScheme);
    },
    [setColorScheme],
  );
  const handleNavigate = useCallback((target: ProfileNavigationTarget | Href) => {
    router.push(target as Href);
  }, []);
  const handleStartLocally = useCallback(() => {
    router.replace("/onboarding");
  }, []);
  const handleHideAddon = useCallback(
    (instanceId: string) => removeItem("profile", instanceId),
    [removeItem],
  );
  return {
    handleToggleDarkMode,
    handleNavigate,
    handleStartLocally,
    handleHideAddon,
  };
}
