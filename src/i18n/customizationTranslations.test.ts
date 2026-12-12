import ar from "./locales/ar";
import en from "./locales/en";

const customizationLabelKeys = [
  "chooseScreen",
  "editorTitle",
  "dragItem",
  "resize",
  "hide",
  "show",
  "showItem",
  "save",
  "saveChanges",
  "discardChanges",
  "saveAndExit",
  "discardAndExit",
  "keepEditing",
  "unsavedChangesTitle",
  "unsavedChangesMessage",
  "reset",
  "prefixConflict",
  "conflictMessage",
  "replace",
  "keepBoth",
  "cancelConflict",
  "duplicateTitle",
  "duplicateMessage",
  "unsupportedTitle",
  "unsupportedMessage",
  "editingScreen",
  "toolbarSave",
  "toolbarCancel",
  "toolbarReset",
  "toolbarAdd",
  "saving",
  "addPickerTitle",
  "addPickerEmpty",
  "alreadyOnScreen",
  "addonBadge",
  "builtinBadge",
  "close",
] as const satisfies readonly (keyof typeof en.customization)[];

describe("customization translations", () => {
  it.each(customizationLabelKeys)(
    "provides the %s label in English and Arabic",
    (key) => {
      expect(en.customization[key]).toEqual(expect.any(String));
      expect(ar.customization[key]).toEqual(expect.any(String));
    },
  );
});
