import { router } from "expo-router";
import {
  prefetchRoute,
  resetRoutePrefetchCache,
  resolveTabHref,
} from "../routePrefetch";

jest.mock("expo-router", () => ({
  router: { prefetch: jest.fn() },
}));

describe("route prefetch", () => {
  const originalConnection = Object.getOwnPropertyDescriptor(
    globalThis,
    "navigator",
  );

  beforeEach(() => {
    resetRoutePrefetchCache();
    (router.prefetch as jest.Mock).mockClear();
    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: {},
    });
  });

  afterAll(() => {
    if (originalConnection) {
      Object.defineProperty(globalThis, "navigator", originalConnection);
    }
  });

  it("prefetches a route once on intent", () => {
    expect(prefetchRoute("/nutritionLabelLab")).toBe(true);
    expect(prefetchRoute("/nutritionLabelLab")).toBe(false);
    expect(router.prefetch).toHaveBeenCalledTimes(1);
  });

  it("skips prefetch when the network is constrained", () => {
    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: { connection: { effectiveType: "2g" } },
    });
    expect(prefetchRoute("/nutritionLabelLab")).toBe(false);
    expect(router.prefetch).not.toHaveBeenCalled();
  });

  it("resolves only known tab routes", () => {
    expect(resolveTabHref("(home)")).toBe("/(auth)/(tabs)/(home)");
    expect(resolveTabHref("(unknown)")).toBeNull();
  });
});
