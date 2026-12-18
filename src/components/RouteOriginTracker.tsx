import { useEffect } from "react";
import { useGlobalSearchParams, useSegments } from "expo-router";
import {
  buildRouteHref,
  getPathnameOnly,
  recordVisitedRoute,
} from "@/src/utils/navigation/routeOrigin";

const IGNORED_ORIGIN_PATHS = new Set([
  "/",
  "/onboarding",
  "/login",
  "/register",
]);

const RouteOriginTracker = () => {
  const segments = useSegments();
  const searchParams = useGlobalSearchParams();

  useEffect(() => {
    const href = buildRouteHref(segments, searchParams);
    if (!href) return;
    if (IGNORED_ORIGIN_PATHS.has(getPathnameOnly(href))) return;
    recordVisitedRoute(href);
  }, [segments, searchParams]);

  return null;
};

export default RouteOriginTracker;
