import type { HomeWidgetRendererProps } from "./HomeWidgetRenderer";
import { areHomeWidgetPropsEqual } from "./homeWidgetPropsComparison";

const itemRef = { widgetId: "widget" };
const descriptorRefs = new Map<string, { integration: { component: string; presentation: "inline" } }>();

const makeProps = (
  component: string | undefined,
  overrides: Record<string, unknown> = {},
): HomeWidgetRendererProps =>
  ({
    item: itemRef,
    descriptor: (() => {
      if (!component) return undefined;
      if (!descriptorRefs.has(component)) {
        descriptorRefs.set(component, { integration: { component, presentation: "inline" } });
      }
      return descriptorRefs.get(component);
    })(),
    iconColor: "#000",
    chevronName: "chevron",
    dailyTargets: {
      tier: "balanced",
      tdeeKcal: 2000,
      bmrKcal: 1500,
      isDayAdjusted: false,
      dayOfWeek: 1,
      hydrationTargetMl: 2500,
    },
    onDateChange: () => undefined,
    startDate: "2026-03-01",
    endDate: "2026-03-07",
    onHideAddon: () => undefined,
    ...overrides,
  }) as unknown as HomeWidgetRendererProps;

const sameAndDifferent = (
  component: string | undefined,
  overrides: Record<string, unknown>[],
) => {
  const prev = makeProps(component);
  expect(areHomeWidgetPropsEqual(prev, makeProps(component))).toBe(true);
  for (const override of overrides) {
    expect(
      areHomeWidgetPropsEqual(prev, makeProps(component, override)),
    ).toBe(false);
  }
};

describe("homeWidgetPropsComparison", () => {
  it("requires same item and descriptor identity", () => {
    const base = makeProps("home.mealHistory");
    const nextItem = { widgetId: "widget" };
    expect(
      areHomeWidgetPropsEqual(base, { ...base, item: nextItem as never }),
    ).toBe(false);
    expect(
      areHomeWidgetPropsEqual(base, {
        ...base,
        descriptor: {
          integration: { component: "home.mealHistory", presentation: "inline" },
        } as unknown as HomeWidgetRendererProps["descriptor"],
      }),
    ).toBe(false);
  });

  it("compares icon color widgets", () => {
    sameAndDifferent("home.mealHistory", [{ iconColor: "#fff" }]);
    sameAndDifferent("home.addonStore", [{ iconColor: "#fff" }]);
  });

  it("compares daily target widgets across every field", () => {
    const base = makeProps("home.dailyTargets");
    const daily = base.dailyTargets;
    sameAndDifferent("home.dailyTargets", [
      { chevronName: "chevron-back" },
      { dailyTargets: { ...daily, tier: "high" } },
      { dailyTargets: { ...daily, tdeeKcal: 2100 } },
      { dailyTargets: { ...daily, bmrKcal: 1600 } },
      { dailyTargets: { ...daily, isDayAdjusted: true } },
      { dailyTargets: { ...daily, dayOfWeek: 2 } },
    ]);
  });

  it("compares date selectors and date ranges", () => {
    const base = makeProps("home.dateSelector");
    expect(
      areHomeWidgetPropsEqual(base, {
        ...base,
        onDateChange: () => undefined,
      }),
    ).toBe(false);
    expect(areHomeWidgetPropsEqual(base, base)).toBe(true);

    sameAndDifferent("home.overview", [
      { startDate: "2026-02-01" },
      { endDate: "2026-03-08" },
    ]);
    sameAndDifferent("home.meals", [{ startDate: "2026-02-01" }]);
  });

  it("compares water widgets by start date and hydration target", () => {
    const base = makeProps("home.water");
    const daily = base.dailyTargets;
    sameAndDifferent("home.water", [
      { startDate: "2026-02-01" },
      { dailyTargets: { ...daily, hydrationTargetMl: 3000 } },
    ]);
  });

  it("compares start-date widgets and treats weight and voice as equal", () => {
    sameAndDifferent("home.nutritionInsights", [
      { startDate: "2026-02-01" },
    ]);
    sameAndDifferent("home.tips", [{ startDate: "2026-02-01" }]);
    sameAndDifferent("home.aiRecommendation", [{ startDate: "2026-02-01" }]);

    const weight = makeProps("home.weight");
    expect(
      areHomeWidgetPropsEqual(weight, {
        ...weight,
        startDate: "2026-02-01",
        iconColor: "#fff",
      }),
    ).toBe(true);
    const voice = makeProps("home.voiceInput");
    expect(
      areHomeWidgetPropsEqual(voice, {
        ...voice,
        endDate: "2026-04-01",
      }),
    ).toBe(true);
  });

  it("compares addon callbacks for unknown or missing widget keys", () => {
    const unknownDescriptor = makeProps("custom.widget");
    expect(areHomeWidgetPropsEqual(unknownDescriptor, unknownDescriptor)).toBe(
      true,
    );
    expect(
      areHomeWidgetPropsEqual(unknownDescriptor, {
        ...unknownDescriptor,
        onHideAddon: () => undefined,
      }),
    ).toBe(false);

    const missingKey = makeProps(undefined);
    expect(areHomeWidgetPropsEqual(missingKey, missingKey)).toBe(true);
    expect(
      areHomeWidgetPropsEqual(missingKey, {
        ...missingKey,
        onHideAddon: () => undefined,
      }),
    ).toBe(false);

    const mappedByWidgetId = makeProps(undefined, {
      item: { widgetId: "daily_targets.summary" },
    });
    expect(
      areHomeWidgetPropsEqual(mappedByWidgetId, mappedByWidgetId),
    ).toBe(true);
    expect(
      areHomeWidgetPropsEqual(mappedByWidgetId, {
        ...mappedByWidgetId,
        iconColor: "#123",
      }),
    ).toBe(true);
    expect(
      areHomeWidgetPropsEqual(mappedByWidgetId, {
        ...mappedByWidgetId,
        chevronName: "chevron-back",
      }),
    ).toBe(false);
  });
});
