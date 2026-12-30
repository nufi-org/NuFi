import { builderExceptionError, builderOutcomeError } from "./feedback";

const t = jest.fn((key: string, options?: { defaultValue?: string }) =>
  options?.defaultValue ? `${key}=${options.defaultValue}` : key,
) as never;

describe("customBuilder feedback", () => {
  it("maps outcome errors through translation keys with default values", () => {
    expect(builderOutcomeError(t, "too_large")).toBe(
      "favorites.builder.errors.too_large=too_large",
    );
  });

  it("translates every exception instead of exposing raw error messages", () => {
    expect(builderExceptionError(t, new Error("boom"), "fallback.key")).toBe(
      "fallback.key",
    );
    expect(builderExceptionError(t, "raw failure", "fallback.key")).toBe(
      "fallback.key",
    );
    expect(builderExceptionError(t, null, "fallback.key")).toBe("fallback.key");
  });
});
