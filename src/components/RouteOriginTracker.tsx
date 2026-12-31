import { useEffect } from "react";
import { useGlobalSearchParams, useSegments } from "expo-router";
import { noteRoutePathnameChanged } from "@/src/utils/navigation/jumpIntent";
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
    const pathname = getPathnameOnly(href);
    if (IGNORED_ORIGIN_PATHS.has(pathname)) return;
    noteRoutePathnameChanged(pathname);
    recordVisitedRoute(href);
  }, [segments, searchParams]);

  return null;
};

export default RouteOriginTracker;
