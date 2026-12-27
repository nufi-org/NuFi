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

export function buildRouteHref(
  segments: readonly string[],
  searchParams?: SearchParamRecord,
): string | null {
  const cleaned = segments.filter((segment) => Boolean(segment));
  if (cleaned.length === 0) return null;

  if (cleaned[cleaned.length - 1] === "index") {
    cleaned.pop();
  }

  const pathname = cleaned.length > 0 ? `/${cleaned.join("/")}` : "/";
  if (!searchParams) return pathname;

  const queryParts: string[] = [];
  const keys = Object.keys(searchParams).sort((left, right) => left.localeCompare(right));
  for (const key of keys) {
    if (
      key === "returnTo" ||
      key.startsWith("__EXPO_ROUTER") ||
      EPHEMERAL_FOCUS_PARAMS.has(key)
    ) {
      continue;
    }
    const raw = searchParams[key];
    const value = Array.isArray(raw) ? raw[0] : raw;
    if (typeof value === "string" && value.length > 0) {
      queryParts.push(
        `${encodeURIComponent(key)}=${encodeURIComponent(value)}`,
      );
    }
  }

  return queryParts.length > 0 ? `${pathname}?${queryParts.join("&")}` : pathname;
}

export function sanitizeReturnTo(
  raw: unknown,
  currentRoute?: string | null,
): string | null {
  const candidate = Array.isArray(raw) ? raw[0] : raw;
  if (typeof candidate !== "string") return null;

  const trimmed = candidate.trim();
  if (
    trimmed.length === 0 ||
    trimmed.length > 512 ||
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.includes("://")
  ) {
    return null;
  }

  const hashIndex = trimmed.indexOf("#");
  const normalized = hashIndex >= 0 ? trimmed.slice(0, hashIndex) : trimmed;

  const candidatePath = getPathnameOnly(normalized);
  const currentPath = getPathnameOnly(currentRoute);
  if (currentPath && candidatePath === currentPath) {
    return null;
  }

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
  routerCanGoBack: boolean;
  fallbackRoute: string;
}

export function resolveBackPlan(
  input: ResolveBackPlanInput,
): BackNavigationPlan {
  const {
    currentRoute,
    returnToParam,
    localStackCanGoBack,
    routerCanGoBack,
    fallbackRoute,
  } = input;

  // Redirect back to the origin screen ONLY when that origin explicitly
  // redirected the user here via `returnTo`. Session-wide visited history
  // must never hijack back navigation when entering a screen normally.
  const explicitOrigin = sanitizeReturnTo(returnToParam, currentRoute);

  if (explicitOrigin) {
    const currentTab = getTabGroup(currentRoute);
    const originTab = getTabGroup(explicitOrigin);
    const isSameTab =
      Boolean(currentTab) && Boolean(originTab) && currentTab === originTab;
    const isOriginTabRoot =
      Boolean(originTab) &&
      getPathnameOnly(explicitOrigin) === `/(auth)/(tabs)/${originTab}`;

    if (isSameTab && localStackCanGoBack) {
      return { type: "pop_local_stack" };
    }

    if (!isSameTab || !isOriginTabRoot || !localStackCanGoBack) {
      return {
        type: "cross_tab_navigate",
        target: explicitOrigin,
        popLocalStack: localStackCanGoBack && !isSameTab,
      };
    }
  }

  if (localStackCanGoBack) {
    return { type: "pop_local_stack" };
  }

  if (fallbackRoute) {
    return { type: "replace_fallback", target: fallbackRoute };
  }

  if (routerCanGoBack) {
    return { type: "router_back" };
  }

  return { type: "replace_fallback", target: fallbackRoute };
}
