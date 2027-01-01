import {
  getPathnameOnly,
  resolveBackPlan,
  sanitizeReturnTo,
  type BackNavigationPlan,
  type ResolveBackPlanInput,
} from "./routeOrigin";

export interface JumpIntentTargetLike {
  pathname: string;
  params?: Record<string, unknown>;
}

type MaybeJumpIntentTarget = JumpIntentTargetLike | string | null | undefined;

interface ActiveJumpIntent {
  origin: string;
  registeredEpoch: number;
}

let navigationEpoch = 0;
const intentsByDestination = new Map<string, ActiveJumpIntent>();

const normalizeDestinationPath = (
  raw: string | null | undefined,
): string | null => {
  if (typeof raw !== "string") return null;
  const pathname = getPathnameOnly(raw);
  if (!pathname.startsWith("/")) return null;
  if (pathname.includes("://")) return null;
  return pathname;
};

const getReturnFromString = (target: string): string | null => {
  const queryIndex = target.indexOf("?");
  if (queryIndex < 0) return null;
  return new URLSearchParams(target.slice(queryIndex + 1)).get("returnTo");
};

const getReturnFromParams = (target: JumpIntentTargetLike): string | null => {
  const raw = target.params?.returnTo;
  const candidate = Array.isArray(raw) ? raw[0] : raw;
  if (typeof candidate !== "string") return null;
  return candidate.length > 0 ? candidate : null;
};

const extractReturnToParam = (
  target: MaybeJumpIntentTarget,
): string | null => {
  if (typeof target === "string") return getReturnFromString(target);
  if (!target || typeof target.pathname !== "string") return null;
  return getReturnFromParams(target);
};

/**
 * Records an unconsumed jump intent for the destination screen of an
 * edit-jump button. The intent is honored exactly once by the destination's
 * back handler and invalidated by any later route transition.
 */
export function registerJumpIntent(
  origin: string | null | undefined,
  destinationPathname: string | null | undefined,
): void {
  const destination = normalizeDestinationPath(destinationPathname);
  if (!destination) return;
  const sanitizedOrigin = sanitizeReturnTo(origin);
  if (!sanitizedOrigin) return;
  intentsByDestination.set(destination, {
    origin: sanitizedOrigin,
    registeredEpoch: navigationEpoch,
  });
}

/**
 * Registers a jump intent from a navigation target that carries a
 * `returnTo` param (object targets built by tip/advisor/profile factories).
 */
export function registerJumpIntentFromTarget(
  target: unknown,
): void {
  const candidate = target as MaybeJumpIntentTarget;
  const destination =
    typeof candidate === "string" ? candidate : candidate?.pathname ?? null;
  registerJumpIntent(extractReturnToParam(candidate), destination);
}

/**
 * Marks a route transition. Any jump intent that was not registered for the
 * immediately preceding navigation into the newly active route is dropped,
 * which invalidates stale intents after browser back, tab/menu navigation,
 * screen blur/unmount, or a later manual revisit of the destination.
 */
export function noteRoutePathnameChanged(pathname: string | undefined): void {
  navigationEpoch += 1;
  const current = normalizeDestinationPath(pathname);
  if (!current) {
    intentsByDestination.clear();
    return;
  }
  for (const [destination, intent] of intentsByDestination) {
    const armed =
      destination === current && intent.registeredEpoch === navigationEpoch - 1;
    if (!armed) intentsByDestination.delete(destination);
  }
}

export function hasActiveJumpIntent(
  destinationPathname: string | null | undefined,
): boolean {
  const destination = normalizeDestinationPath(destinationPathname);
  return Boolean(destination && intentsByDestination.has(destination));
}

/**
 * Returns the origin only when an unconsumed intent exists for this exact
 * destination and the URL `returnTo` param matches it. The intent is always
 * consumed (deleted) by this call so it can never hijack a later visit.
 */
export function consumeJumpIntent(
  destinationPathname: string | null | undefined,
  returnToParam: unknown,
  currentRoute?: string | null,
): string | null {
  const destination = normalizeDestinationPath(destinationPathname);
  if (!destination) return null;
  const intent = intentsByDestination.get(destination);
  intentsByDestination.delete(destination);
  if (!intent) return null;
  const origin = sanitizeReturnTo(returnToParam, currentRoute);
  if (!origin || origin !== intent.origin) return null;
  return origin;
}

export interface ConsumingBackPlanResult {
  plan: BackNavigationPlan;
  consumedOrigin: string | null;
}

/**
 * Single helper used by every back handler: consume the active jump intent
 * for the current route first, then resolve the back plan with the consumed
 * origin only. Without an active intent the plan prefers real history back
 * (local stack, then router history) and never the last button's origin.
 */
export function resolveConsumingBackPlan(
  input: ResolveBackPlanInput,
): ConsumingBackPlanResult {
  const consumedOrigin = consumeJumpIntent(
    input.currentRoute,
    input.returnToParam,
    input.currentRoute,
  );
  const plan = resolveBackPlan({
    ...input,
    returnToParam: consumedOrigin ?? undefined,
  });
  return { plan, consumedOrigin };
}

export function resetJumpIntentState(): void {
  intentsByDestination.clear();
  navigationEpoch = 0;
}
