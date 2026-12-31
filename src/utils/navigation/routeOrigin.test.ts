import {
  buildRouteHref,
  getPreviousVisitedRoute,
  getRouteHistorySnapshot,
  getTabGroup,
  popVisitedRoute,
  recordVisitedRoute,
  resetRouteHistory,
  resolveBackPlan,
  sanitizeReturnTo,
} from "./routeOrigin";

describe("routeOrigin", () => {
  beforeEach(() => {
    resetRouteHistory();
  });

  it("normalizes route segments and omits internal returnTo params", () => {
    expect(buildRouteHref(["(auth)", "(tabs)", "(home)", "index"])).toBe(
      "/(auth)/(tabs)/(home)",
    );
    expect(
      buildRouteHref(["(auth)", "(tabs)", "(home)", "micronutrients"], {
        date: "2026-12-18",
        returnTo: "/(auth)/(tabs)/(profile)/nutritionSystem",
        focusSection: "status_summary",
        focusIntent: "daily_targets",
        focusTs: "123-1",
      }),
    ).toBe("/(auth)/(tabs)/(home)/micronutrients?date=2026-12-18");
    expect(buildRouteHref([])).toBeNull();
  });

  it("sanitizes returnTo to block invalid, external, or self targets", () => {
    expect(
      sanitizeReturnTo(
        "/(auth)/(tabs)/(home)",
        "/(auth)/(tabs)/(profile)/nutritionSystem",
      ),
    ).toBe("/(auth)/(tabs)/(home)");
    expect(
      sanitizeReturnTo(
        ["/(auth)/(tabs)/(home)/micronutrients?date=2026-12-18"],
        "/(auth)/(tabs)/(profile)/nutritionSystem",
      ),
    ).toBe("/(auth)/(tabs)/(home)/micronutrients?date=2026-12-18");
    expect(
      sanitizeReturnTo(
        "/(auth)/(tabs)/(profile)/nutritionSystem?x=1",
        "/(auth)/(tabs)/(profile)/nutritionSystem",
      ),
    ).toBeNull();
    expect(sanitizeReturnTo("https://evil.example.com")).toBeNull();
    expect(sanitizeReturnTo("//evil.example.com")).toBeNull();
    expect(sanitizeReturnTo("relative/path")).toBeNull();
  });

  it("extracts tab groups accurately", () => {
    expect(getTabGroup("/(auth)/(tabs)/(profile)/nutritionSystem")).toBe(
      "(profile)",
    );
    expect(
      getTabGroup("/(auth)/(tabs)/(home)/micronutrients?date=2026-12-18"),
    ).toBe("(home)");
    expect(getTabGroup("/addonsStore")).toBeNull();
  });

  it("records route history and unwinds cleanly on back navigation", () => {
    recordVisitedRoute("/(auth)/(tabs)/(home)");
    recordVisitedRoute("/(auth)/(tabs)/(home)/micronutrients?date=2026-12-18");
    recordVisitedRoute("/(auth)/(tabs)/(profile)/nutritionSystem");

    expect(
      getPreviousVisitedRoute("/(auth)/(tabs)/(profile)/nutritionSystem"),
    ).toBe("/(auth)/(tabs)/(home)/micronutrients?date=2026-12-18");

    recordVisitedRoute("/(auth)/(tabs)/(home)/micronutrients?date=2026-12-18");
    expect(getRouteHistorySnapshot()).toEqual([
      "/(auth)/(tabs)/(home)",
      "/(auth)/(tabs)/(home)/micronutrients?date=2026-12-18",
    ]);
    expect(
      getPreviousVisitedRoute(
        "/(auth)/(tabs)/(home)/micronutrients?date=2026-12-18",
      ),
    ).toBe("/(auth)/(tabs)/(home)");

    popVisitedRoute("/(auth)/(tabs)/(home)/micronutrients?date=2026-12-18");
    expect(getRouteHistorySnapshot()).toEqual(["/(auth)/(tabs)/(home)"]);
  });

  it("pops local stack when entered from same tab (Profile -> NutritionSystem)", () => {
    recordVisitedRoute("/(auth)/(tabs)/(profile)");
    recordVisitedRoute("/(auth)/(tabs)/(profile)/nutritionSystem");

    expect(
      resolveBackPlan({
        currentRoute: "/(auth)/(tabs)/(profile)/nutritionSystem",
        returnToParam: "/(auth)/(tabs)/(profile)",
        localStackCanGoBack: true,
        routerCanGoBack: true,
        fallbackRoute: "/(auth)/(tabs)/(profile)",
      }),
    ).toEqual({ type: "pop_local_stack" });
  });

  it("ignores unrelated session history when no returnTo redirect was passed (returns to default previous screen)", () => {
    recordVisitedRoute("/(auth)/(tabs)/(profile)");
    recordVisitedRoute("/(auth)/(tabs)/(home)");
    recordVisitedRoute("/(auth)/(tabs)/(home)/micronutrients?date=2026-12-18");
    recordVisitedRoute("/(auth)/(tabs)/(profile)/nutritionSystem");

    // Local stack exists inside current tab -> pops to default previous screen in same tab
    expect(
      resolveBackPlan({
        currentRoute: "/(auth)/(tabs)/(profile)/nutritionSystem",
        returnToParam: undefined,
        localStackCanGoBack: true,
        routerCanGoBack: true,
        fallbackRoute: "/(auth)/(tabs)/(profile)",
      }),
    ).toEqual({
      type: "pop_local_stack",
    });

    // No local stack in current tab and no returnTo -> real router history back
    expect(
      resolveBackPlan({
        currentRoute: "/(auth)/(tabs)/(profile)/handCalibration",
        returnToParam: undefined,
        localStackCanGoBack: false,
        routerCanGoBack: true,
        fallbackRoute: "/(auth)/(tabs)/(profile)",
      }),
    ).toEqual({
      type: "router_back",
    });

    // No history at all -> screen's natural parent fallback
    expect(
      resolveBackPlan({
        currentRoute: "/(auth)/(tabs)/(profile)/handCalibration",
        returnToParam: undefined,
        localStackCanGoBack: false,
        routerCanGoBack: false,
        fallbackRoute: "/(auth)/(tabs)/(profile)",
      }),
    ).toEqual({
      type: "replace_fallback",
      target: "/(auth)/(tabs)/(profile)",
    });
  });

  it("returns to explicit origin screen with preserved query parameters only when redirected via returnTo", () => {
    recordVisitedRoute("/(auth)/(tabs)/(home)");
    recordVisitedRoute("/(auth)/(tabs)/(home)/micronutrients?date=2026-12-18");
    recordVisitedRoute("/(auth)/(tabs)/(profile)/nutritionSystem");

    expect(
      resolveBackPlan({
        currentRoute: "/(auth)/(tabs)/(profile)/nutritionSystem",
        returnToParam: "/(auth)/(tabs)/(home)/micronutrients?date=2026-12-18",
        localStackCanGoBack: false,
        routerCanGoBack: true,
        fallbackRoute: "/(auth)/(tabs)/(profile)",
      }),
    ).toEqual({
      type: "cross_tab_navigate",
      target: "/(auth)/(tabs)/(home)/micronutrients?date=2026-12-18",
      popLocalStack: false,
    });

    // Cross-tab redirect when local stack also has entries pops local stack to clean up tab before navigating back
    expect(
      resolveBackPlan({
        currentRoute: "/(auth)/(tabs)/(profile)/nutritionSystem",
        returnToParam:
          "/(auth)/(tabs)/(home)/aiRecommendation?startDate=2026-12-18&endDate=2026-12-18",
        localStackCanGoBack: true,
        routerCanGoBack: true,
        fallbackRoute: "/(auth)/(tabs)/(profile)",
      }),
    ).toEqual({
      type: "cross_tab_navigate",
      target:
        "/(auth)/(tabs)/(home)/aiRecommendation?startDate=2026-12-18&endDate=2026-12-18",
      popLocalStack: true,
    });
  });

  it("falls back safely when opened directly with no history and invalid returnTo", () => {
    expect(
      resolveBackPlan({
        currentRoute: "/(auth)/(tabs)/(profile)/nutritionSystem",
        returnToParam: "https://external.example.com",
        localStackCanGoBack: false,
        routerCanGoBack: true,
        fallbackRoute: "/(auth)/(tabs)/(profile)",
      }),
    ).toEqual({
      type: "router_back",
    });

    expect(
      resolveBackPlan({
        currentRoute: "/(auth)/(tabs)/(profile)/nutritionSystem",
        returnToParam: "https://external.example.com",
        localStackCanGoBack: false,
        routerCanGoBack: false,
        fallbackRoute: "/(auth)/(tabs)/(profile)",
      }),
    ).toEqual({
      type: "replace_fallback",
      target: "/(auth)/(tabs)/(profile)",
    });
  });
});
