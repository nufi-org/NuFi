import { isValidEmail } from "./utils";

describe("login validation", () => {
  it("accepts modern and standard email formats", () => {
    expect(isValidEmail("name@example.com")).toBe(true);
    expect(isValidEmail("name+app@example.co")).toBe(true);
  });

  it("rejects malformed email addresses", () => {
    expect(isValidEmail("name")).toBe(false);
    expect(isValidEmail("name@")).toBe(false);
  });
});
