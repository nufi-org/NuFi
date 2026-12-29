import { replaceStandaloneWawSpaces } from "../normalizationRules";

describe("replaceStandaloneWawSpaces", () => {
  it("replaces whitespace around a standalone waw with a separator", () => {
    expect(replaceStandaloneWawSpaces("تفاح  و  موز")).toBe("تفاح | موز");
    expect(replaceStandaloneWawSpaces("تفاح وموز")).toBe("تفاح وموز");
    expect(replaceStandaloneWawSpaces("تفاح و")).toBe("تفاح و");
    expect(replaceStandaloneWawSpaces("  تفاح   موز  ")).toBe("  تفاح   موز  ");
  });
});
