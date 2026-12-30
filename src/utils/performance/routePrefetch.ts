import { router, type Href } from "expo-router";
import { isConstrainedNetwork } from "./scheduling";

const prefetchedRoutes = new Set<string>();
const prefetchInFlight = new Set<string>();

const toRouteKey = (href: Href): string =>
  typeof href === "string" ? href : JSON.stringify(href);

export const resetRoutePrefetchCache = (): void => {
  prefetchedRoutes.clear();
  prefetchInFlight.clear();
};

export const prefetchRoute = (href?: Href | null): boolean => {
  if (!href) return false;
  if (isConstrainedNetwork()) return false;
  const key = toRouteKey(href);
  if (prefetchedRoutes.has(key) || prefetchInFlight.has(key)) return false;
  if (!router || typeof router.prefetch !== "function") return false;
  prefetchInFlight.add(key);
  try {
    router.prefetch(href);
    prefetchedRoutes.add(key);
    return true;
  } catch {
    return false;
  } finally {
    prefetchInFlight.delete(key);
  }
};

const TAB_ROUTE_NAMES = new Set([
  "(home)",
  "(foods)",
  "(achievements)",
  "(transformation)",
  "(profile)",
]);

export const resolveTabHref = (routeName: string): Href | null => {
  if (!TAB_ROUTE_NAMES.has(routeName)) return null;
  return `/(auth)/(tabs)/${routeName}` as Href;
};
