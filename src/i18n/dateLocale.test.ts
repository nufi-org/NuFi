import { ar, enUS } from "date-fns/locale";
import { getDateLocale } from "./dateLocale";

describe("getDateLocale", () => {
  it("returns the Arabic locale for Arabic language tags", () => {
    expect(getDateLocale("ar")).toBe(ar);
    expect(getDateLocale("ar-EG")).toBe(ar);
  });

  it("falls back to English for English and unsupported tags", () => {
    expect(getDateLocale("en")).toBe(enUS);
    expect(getDateLocale("en-US")).toBe(enUS);
    expect(getDateLocale("fr-FR")).toBe(enUS);
  });
});
