import ar from "../ar";
import en from "../en";

describe("Data & Layout i18n contract", () => {
  it("keeps exact Arabic screen and global layout confirmation copy", () => {
    expect(ar.dataLayout.dialogs.screenLayout.body).toBe(
      "سيتم إرجاع أماكن الأزرار والويدجت في شاشة {{screen}} فقط إلى التخطيط الافتراضي. لن تتأثر باقي الشاشات أو بياناتك.",
    );
    expect(ar.dataLayout.dialogs.screenLayout.action).toBe("إرجاع هذه الشاشة");
    expect(ar.dataLayout.dialogs.globalLayout.body).toBe(
      "سيتم إرجاع أماكن الأزرار والويدجت إلى التخطيط الافتراضي. لن تتأثر وجباتك أو سجل وزنك.",
    );
    expect(ar.dataLayout.dialogs.globalLayout.action).toBe("إرجاع التخطيط");
  });

  it("defines the same dataLayout key slices in English and Arabic", () => {
    expect(Object.keys(en.dataLayout).sort()).toEqual(
      Object.keys(ar.dataLayout).sort(),
    );
    expect(Object.keys(en.dataLayout.dialogs).sort()).toEqual(
      Object.keys(ar.dataLayout.dialogs).sort(),
    );
    expect(Object.keys(en.dataLayout.recovery).sort()).toEqual(
      Object.keys(ar.dataLayout.recovery).sort(),
    );
    expect(Object.keys(en.dataLayout.layouts).sort()).toEqual(
      Object.keys(ar.dataLayout.layouts).sort(),
    );
    expect(Object.keys(en.dataLayout.logs).sort()).toEqual(
      Object.keys(ar.dataLayout.logs).sort(),
    );
    expect(Object.keys(en.dataLayout.highRisk).sort()).toEqual(
      Object.keys(ar.dataLayout.highRisk).sort(),
    );
    expect(en.profile.DATA_AND_LAYOUT).toBeTruthy();
    expect(ar.profile.DATA_AND_LAYOUT).toBe("البيانات والتخطيط");
  });
});
