import { useCallback } from "react";
import { type ColorValue } from "react-native";
import {
  router,
  useGlobalSearchParams,
  useNavigation,
  useSegments,
  type Href,
} from "expo-router";
import StackHeaderBackButton from "./index";
import { resolveConsumingBackPlan } from "@/src/utils/navigation/jumpIntent";
import {
  buildRouteHref,
  popVisitedRoute,
  resolveBackPlan as resolveBackPlanType,
} from "@/src/utils/navigation/routeOrigin";

export interface OriginStackHeaderBackButtonProps {
  tintColor?: ColorValue;
  canGoBack?: boolean;
  fallbackRoute: string;
}

type BackNavigation = {
  canGoBack?: () => boolean;
  goBack?: () => void;
  dispatch?: (action: { type: "POP_TO_TOP" }) => void;
};

type BackPlan = ReturnType<typeof resolveBackPlanType>;

const canLocalNavigationGoBack = (
  navigation: BackNavigation | undefined,
): boolean => {
  if (!navigation) return false;
  if (typeof navigation.canGoBack !== "function") return false;
  return navigation.canGoBack();
};

const canPopLocalStackToTop = (
  navigation: BackNavigation | undefined,
): boolean => {
  if (!canLocalNavigationGoBack(navigation)) return false;
  return typeof navigation?.dispatch === "function";
};

const executePopLocalStack = (navigation?: BackNavigation): void => {
  if (canLocalNavigationGoBack(navigation)) {
    navigation?.goBack?.();
    return;
  }
  router.back();
};

const executeCrossTabNavigate = (
  plan: Extract<BackPlan, { type: "cross_tab_navigate" }>,
  navigation?: BackNavigation,
): void => {
  if (plan.popLocalStack && canPopLocalStackToTop(navigation)) {
    navigation?.dispatch?.({ type: "POP_TO_TOP" });
  }
  router.navigate(plan.target as Href);
};

const executeBackPlan = (
  plan: BackPlan,
  navigation?: BackNavigation,
): void => {
  if (plan.type === "pop_local_stack") {
    executePopLocalStack(navigation);
    return;
  }
  if (plan.type === "cross_tab_navigate") {
    executeCrossTabNavigate(plan, navigation);
    return;
  }
  if (plan.type === "router_back") {
    router.back();
    return;
  }
  router.replace(plan.target as Href);
};

const OriginStackHeaderBackButton = ({
  tintColor,
  canGoBack,
  fallbackRoute,
}: OriginStackHeaderBackButtonProps) => {
  const navigation = useNavigation();
  const segments = useSegments();
  const searchParams = useGlobalSearchParams();

  const currentRoute = buildRouteHref(segments, searchParams);
  const returnToParam = searchParams.returnTo;

  const handlePress = useCallback(() => {
    const { plan } = resolveConsumingBackPlan({
      currentRoute,
      returnToParam,
      localStackCanGoBack: Boolean(canGoBack),
      routerCanGoBack:
        typeof router.canGoBack === "function" ? router.canGoBack() : false,
      fallbackRoute,
    });

    popVisitedRoute(currentRoute);
    executeBackPlan(plan, navigation as unknown as BackNavigation);
  }, [canGoBack, currentRoute, fallbackRoute, navigation, returnToParam]);

  return (
    <StackHeaderBackButton
      tintColor={tintColor}
      canGoBack
      preferCustomOnPress
      onPress={handlePress}
    />
  );
};

export default OriginStackHeaderBackButton;
