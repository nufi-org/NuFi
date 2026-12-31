export type SearchParamRecord = Record<string, string | string[] | undefined>;

export type BackNavigationPlan =
  | { type: "pop_local_stack" }
  | { type: "cross_tab_navigate"; target: string; popLocalStack: boolean }
  | { type: "router_back" }
  | { type: "replace_fallback"; target: string };

const MAX_HISTORY_ENTRIES = 30;
const routeHistory: string[] = [];

export function getPathnameOnly(href: string | null | undefined): string {
  if (!href) return "";
  const hashIndex = href.indexOf("#");
  const withoutHash = hashIndex >= 0 ? href.slice(0, hashIndex) : href;
  const queryIndex = withoutHash.indexOf("?");
  return queryIndex >= 0 ? withoutHash.slice(0, queryIndex) : withoutHash;
}

export function getTabGroup(route: string | null | undefined): string | null {
  const pathname = getPathnameOnly(route);
  if (!pathname) return null;
  const match = pathname.match(/\/\(tabs\)\/(\([^/]+\))/);
  return match ? match[1] : null;
}

const EPHEMERAL_FOCUS_PARAMS: ReadonlySet<string> = new Set([
  "focusIntent",
  "focusTab",
  "focusSection",
  "focusDay",
  "focusExpand",
  "focusTs",
]);

const buildRoutePathname = (segments: readonly string[]): string | null => {
  const cleaned = segments.filter((segment) => Boolean(segment));
  if (cleaned.length === 0) return null;
  if (cleaned[cleaned.length - 1] === "index") {
    cleaned.pop();
  }
  return cleaned.length > 0 ? `/${cleaned.join("/")}` : "/";
};

const shouldSkipSearchParam = (key: string): boolean => {
  if (key === "returnTo") return true;
  if (key.startsWith("__EXPO_ROUTER")) return true;
  return EPHEMERAL_FOCUS_PARAMS.has(key);
};

const extractSearchParamValue = (
  raw: string | string[] | undefined,
): string | null => {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (typeof value !== "string") return null;
  return value.length > 0 ? value : null;
};

const buildRouteQueryParts = (searchParams: SearchParamRecord): string[] => {
  const queryParts: string[] = [];
  const keys = Object.keys(searchParams).sort((left, right) =>
    left.localeCompare(right),
  );
  for (const key of keys) {
    if (shouldSkipSearchParam(key)) continue;
    const value = extractSearchParamValue(searchParams[key]);
    if (value === null) continue;
    queryParts.push(`${encodeURIComponent(key)}=${encodeURIComponent(value)}`);
  }
  return queryParts;
};

export function buildRouteHref(
  segments: readonly string[],
  searchParams?: SearchParamRecord,
): string | null {
  const pathname = buildRoutePathname(segments);
  if (!pathname) return null;
  if (!searchParams) return pathname;
  const queryParts = buildRouteQueryParts(searchParams);
  if (queryParts.length === 0) return pathname;
  return `${pathname}?${queryParts.join("&")}`;
}

const resolveReturnToCandidate = (raw: unknown): string | null => {
  const candidate = Array.isArray(raw) ? raw[0] : raw;
  if (typeof candidate !== "string") return null;
  return candidate.trim();
};

const isSafeReturnToPath = (trimmed: string): boolean => {
  if (trimmed.length === 0) return false;
  if (trimmed.length > 512) return false;
  if (!trimmed.startsWith("/")) return false;
  if (trimmed.startsWith("//")) return false;
  return !trimmed.includes("://");
};

const stripHashFragment = (value: string): string => {
  const hashIndex = value.indexOf("#");
  return hashIndex >= 0 ? value.slice(0, hashIndex) : value;
};

const isSameReturnPath = (
  normalized: string,
  currentRoute?: string | null,
): boolean => {
  const currentPath = getPathnameOnly(currentRoute);
  if (!currentPath) return false;
  return getPathnameOnly(normalized) === currentPath;
};

export function sanitizeReturnTo(
  raw: unknown,
  currentRoute?: string | null,
): string | null {
  const candidate = resolveReturnToCandidate(raw);
  if (candidate === null) return null;
  if (!isSafeReturnToPath(candidate)) return null;
  const normalized = stripHashFragment(candidate);
  if (isSameReturnPath(normalized, currentRoute)) return null;
  return normalized;
}

export function recordVisitedRoute(href: string | null | undefined): void {
  if (!href) return;
  const currentTop = routeHistory[routeHistory.length - 1];
  if (currentTop === href) return;

  // If the new route matches the immediate previous entry (e.g. hardware/browser back),
  // unwind the stack rather than appending a duplicate cycle.
  if (routeHistory.length >= 2) {
    const previousEntry = routeHistory[routeHistory.length - 2];
    if (getPathnameOnly(previousEntry) === getPathnameOnly(href)) {
      routeHistory[routeHistory.length - 2] = href;
      routeHistory.pop();
      return;
    }
  }

  // If only query params changed on the same screen, replace the top entry.
  if (currentTop && getPathnameOnly(currentTop) === getPathnameOnly(href)) {
    routeHistory[routeHistory.length - 1] = href;
    return;
  }

  routeHistory.push(href);
  if (routeHistory.length > MAX_HISTORY_ENTRIES) {
    routeHistory.shift();
  }
}

export function popVisitedRoute(currentRoute?: string | null): void {
  if (routeHistory.length === 0) return;
  if (!currentRoute) {
    routeHistory.pop();
    return;
  }
  const currentPath = getPathnameOnly(currentRoute);
  const topPath = getPathnameOnly(routeHistory[routeHistory.length - 1]);
  if (topPath === currentPath) {
    routeHistory.pop();
  }
}

export function getPreviousVisitedRoute(
  currentRoute?: string | null,
): string | null {
  const currentPath = getPathnameOnly(currentRoute);
  for (let i = routeHistory.length - 1; i >= 0; i -= 1) {
    const entry = routeHistory[i];
    if (!currentPath || getPathnameOnly(entry) !== currentPath) {
      return entry;
    }
  }
  return null;
}

export function getRouteHistorySnapshot(): string[] {
  return [...routeHistory];
}

export function resetRouteHistory(): void {
  routeHistory.length = 0;
}

export interface ResolveBackPlanInput {
  currentRoute: string | null;
  returnToParam?: unknown;
  localStackCanGoBack: boolean;
  fallbackRoute: string;
}

const isSameTabGroup = (
  currentRoute: string | null,
  explicitOrigin: string,
): boolean => {
  const currentTab = getTabGroup(currentRoute);
  const originTab = getTabGroup(explicitOrigin);
  if (!currentTab) return false;
  if (!originTab) return false;
  return currentTab === originTab;
};

const isOriginTabRoot = (explicitOrigin: string): boolean => {
  const originTab = getTabGroup(explicitOrigin);
  if (!originTab) return false;
  return getPathnameOnly(explicitOrigin) === `/(auth)/(tabs)/${originTab}`;
};

const shouldCrossTabNavigate = ({
  sameTab,
  originTabRoot,
  localStackCanGoBack,
}: {
  sameTab: boolean;
  originTabRoot: boolean;
  localStackCanGoBack: boolean;
}): boolean => {
  if (!sameTab) return true;
  if (!originTabRoot) return true;
  return !localStackCanGoBack;
};

const resolveExplicitOriginBackPlan = ({
  currentRoute,
  explicitOrigin,
  localStackCanGoBack,
}: {
  currentRoute: string | null;
  explicitOrigin: string;
  localStackCanGoBack: boolean;
}): BackNavigationPlan | null => {
  const sameTab = isSameTabGroup(currentRoute, explicitOrigin);
  const originTabRoot = isOriginTabRoot(explicitOrigin);

  if (sameTab && localStackCanGoBack) {
    return { type: "pop_local_stack" };
  }

  if (
    shouldCrossTabNavigate({ sameTab, originTabRoot, localStackCanGoBack })
  ) {
    const popLocalStack = localStackCanGoBack ? !sameTab : false;
    return {
      type: "cross_tab_navigate",
      target: explicitOrigin,
      popLocalStack,
    };
  }

  return null;
};

export function resolveBackPlan(
  input: ResolveBackPlanInput,
): BackNavigationPlan {
  const {
    currentRoute,
    returnToParam,
    localStackCanGoBack,
    fallbackRoute,
  } = input;

  // Honor an origin redirect ONLY when the caller passed an origin that was
  // just consumed from an active jump intent (see jumpIntent.ts). A stale
  // URL `returnTo` param alone must never hijack back navigation when a
  // screen is entered manually via tab/menu/direct URL.
  const explicitOrigin = sanitizeReturnTo(returnToParam, currentRoute);

  if (explicitOrigin) {
    const originPlan = resolveExplicitOriginBackPlan({
      currentRoute,
      explicitOrigin,
      localStackCanGoBack,
    });
    if (originPlan) return originPlan;
  }

  // With no active jump intent, settle deterministically on the screen's
  // natural parent route. Local stack pops and browser history are only
  // fallbacks: on web, both can replay the Home tab after a manual visit,
  // which is exactly the trap this module exists to prevent.
  if (fallbackRoute) {
    return { type: "replace_fallback", target: fallbackRoute };
  }

  if (localStackCanGoBack) {
    return { type: "pop_local_stack" };
  }

  return { type: "router_back" };
}
