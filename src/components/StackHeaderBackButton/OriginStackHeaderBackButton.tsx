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
import {
  buildRouteHref,
  popVisitedRoute,
  resolveBackPlan,
} from "@/src/utils/navigation/routeOrigin";

export interface OriginStackHeaderBackButtonProps {
  tintColor?: ColorValue;
  canGoBack?: boolean;
  fallbackRoute: string;
}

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
    const plan = resolveBackPlan({
      currentRoute,
      returnToParam,
      localStackCanGoBack: Boolean(canGoBack),
      routerCanGoBack:
        typeof router.canGoBack === "function" ? router.canGoBack() : false,
      fallbackRoute,
    });

    popVisitedRoute(currentRoute);

    if (plan.type === "pop_local_stack") {
      if (
        navigation &&
        typeof navigation.canGoBack === "function" &&
        navigation.canGoBack()
      ) {
        navigation.goBack();
        return;
      }
      router.back();
      return;
    }

    if (plan.type === "cross_tab_navigate") {
      if (
        plan.popLocalStack &&
        navigation &&
        typeof navigation.canGoBack === "function" &&
        navigation.canGoBack() &&
        typeof navigation.dispatch === "function"
      ) {
        navigation.dispatch({ type: "POP_TO_TOP" });
      }
      router.navigate(plan.target as Href);
      return;
    }

    if (plan.type === "router_back") {
      router.back();
      return;
    }

    router.replace(plan.target as Href);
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
