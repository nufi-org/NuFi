import {
  consumeJumpIntent,
  hasActiveJumpIntent,
  noteRoutePathnameChanged,
  registerJumpIntent,
  registerJumpIntentFromTarget,
  resetJumpIntentState,
  resolveConsumingBackPlan,
} from "../jumpIntent";
import { resetRouteHistory } from "../routeOrigin";

const ORIGIN =
  "/(auth)/(tabs)/(home)/micronutrients?date=2026-12-18";
const DESTINATION = "/(auth)/(tabs)/(profile)/nutritionSystem";

const jumpFlow = () => {
  registerJumpIntent(ORIGIN, DESTINATION);
  noteRoutePathnameChanged(DESTINATION);
};

describe("jumpIntent", () => {
  beforeEach(() => {
    resetJumpIntentState();
    resetRouteHistory();
  });

  it("honors an armed intent exactly once for the jump destination", () => {
    jumpFlow();
    expect(hasActiveJumpIntent(DESTINATION)).toBe(true);

    expect(
      consumeJumpIntent(DESTINATION, ORIGIN, DESTINATION),
    ).toBe(ORIGIN);

    // Consume-on-use: a second ask (or later manual visit) must miss.
    expect(
      consumeJumpIntent(DESTINATION, ORIGIN, DESTINATION),
    ).toBeNull();
    expect(hasActiveJumpIntent(DESTINATION)).toBe(false);
  });

  it("invalidates the intent after browser-back or any route change away from the destination", () => {
    jumpFlow();
    // Browser back leaves the destination screen.
    noteRoutePathnameChanged("/(auth)/(tabs)/(home)/micronutrients?date=2026-12-18");
    expect(
      consumeJumpIntent(DESTINATION, ORIGIN, DESTINATION),
    ).toBeNull();
  });

  it("invalidates the intent on a later manual revisit of the destination", () => {
    jumpFlow();
    // User backs out of the destination, then re-enters it manually later.
    noteRoutePathnameChanged("/(auth)/(tabs)/(home)");
    noteRoutePathnameChanged(DESTINATION);
    expect(
      consumeJumpIntent(DESTINATION, ORIGIN, DESTINATION),
    ).toBeNull();
  });

  it("drops the intent when the URL returnTo param does not match it", () => {
    jumpFlow();
    expect(
      consumeJumpIntent(
        DESTINATION,
        "/(auth)/(tabs)/(profile)",
        DESTINATION,
      ),
    ).toBeNull();
    expect(hasActiveJumpIntent(DESTINATION)).toBe(false);
  });

  it("rejects unsafe origins and destinations", () => {
    registerJumpIntent("https://evil.example.com", DESTINATION);
    registerJumpIntent(ORIGIN, "https://evil.example.com");
    registerJumpIntent(ORIGIN, "relative/path");
    noteRoutePathnameChanged(DESTINATION);
    expect(hasActiveJumpIntent(DESTINATION)).toBe(false);
    expect(consumeJumpIntent(DESTINATION, ORIGIN, DESTINATION)).toBeNull();
  });

  it("registers intents from navigation targets carrying returnTo params", () => {
    registerJumpIntentFromTarget({
      pathname: DESTINATION,
      params: { returnTo: ORIGIN, focusTs: "1" },
    });
    registerJumpIntentFromTarget(`${DESTINATION}?returnTo=${encodeURIComponent(ORIGIN)}`);
    noteRoutePathnameChanged(DESTINATION);
    expect(consumeJumpIntent(DESTINATION, ORIGIN, DESTINATION)).toBe(ORIGIN);
  });

  it("resolves an origin back plan only for the armed jump visit", () => {
    jumpFlow();
    const armed = resolveConsumingBackPlan({
      currentRoute: DESTINATION,
      returnToParam: ORIGIN,
      localStackCanGoBack: false,
      fallbackRoute: "/(auth)/(tabs)/(profile)",
    });
    expect(armed.consumedOrigin).toBe(ORIGIN);
    expect(armed.plan).toEqual({
      type: "cross_tab_navigate",
      target: ORIGIN,
      popLocalStack: false,
    });

    // Manual visit with the same lingering URL param: no intent, so the
    // natural parent route wins over both the stale origin and browser
    // history (which may point back at the Home tab).
    const manual = resolveConsumingBackPlan({
      currentRoute: DESTINATION,
      returnToParam: ORIGIN,
      localStackCanGoBack: false,
      fallbackRoute: "/(auth)/(tabs)/(profile)",
    });
    expect(manual.consumedOrigin).toBeNull();
    expect(manual.plan).toEqual({
      type: "replace_fallback",
      target: "/(auth)/(tabs)/(profile)",
    });

    // Router history stays available as the last resort when no parent
    // fallback is provided at all.
    const historyOnly = resolveConsumingBackPlan({
      currentRoute: DESTINATION,
      returnToParam: ORIGIN,
      localStackCanGoBack: false,
      fallbackRoute: "",
    });
    expect(historyOnly.plan).toEqual({ type: "router_back" });
  });

  it("keeps the natural parent fallback for manual entries regardless of local stack or history", () => {
    const localStack = resolveConsumingBackPlan({
      currentRoute: DESTINATION,
      returnToParam: ORIGIN,
      localStackCanGoBack: true,
      fallbackRoute: "/(auth)/(tabs)/(profile)",
    });
    expect(localStack.plan).toEqual({
      type: "replace_fallback",
      target: "/(auth)/(tabs)/(profile)",
    });

    const noHistory = resolveConsumingBackPlan({
      currentRoute: DESTINATION,
      returnToParam: ORIGIN,
      localStackCanGoBack: false,
      fallbackRoute: "/(auth)/(tabs)/(profile)",
    });
    expect(noHistory.plan).toEqual({
      type: "replace_fallback",
      target: "/(auth)/(tabs)/(profile)",
    });
  });
});
