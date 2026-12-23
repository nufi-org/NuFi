import React from "react";
import { Alert } from "react-native";
import { router } from "expo-router";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import type { User } from "@/src/query/hooks/useMe";
import {
  buildUserUpdatePayload,
  createDraft,
  parseNumericInput,
  validateUserDraft,
} from "./userDraftValidation";
import {
  useUpdateUserForm,
  type UseUpdateUserFormParams,
} from "./useUpdateUserForm";

jest.mock("expo-router", () => ({
  router: {
    back: jest.fn(),
  },
}));

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

const t = (key: string) => key;

const baseUser: User = {
  email: "Tariq@Example.com",
  firstName: "Tariq",
  lastName: "Ali",
  age: 29,
  weight: 78.5,
  height: 176,
  gender: "male",
  nutritionalNeed: { calories: 2500, carbs: 300, protein: 140, fat: 70 },
  weightHistory: [],
};

const renderFormHook = (initialParams: UseUpdateUserFormParams) => {
  let latest!: ReturnType<typeof useUpdateUserForm>;
  const Harness = (props: UseUpdateUserFormParams) => {
    latest = useUpdateUserForm(props);
    return null;
  };
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(React.createElement(Harness, initialParams));
  });
  return {
    get current() {
      return latest;
    },
    update: (nextParams: UseUpdateUserFormParams) => {
      act(() => {
        renderer.update(React.createElement(Harness, nextParams));
      });
    },
    unmount: () => {
      act(() => {
        renderer.unmount();
      });
    },
  };
};

describe("userDraftValidation", () => {
  it("creates normalized drafts and guards NaN or missing fields", () => {
    expect(createDraft(baseUser)).toEqual({
      firstName: "Tariq",
      lastName: "Ali",
      email: "Tariq@Example.com",
      age: "29",
      weight: "78.5",
      height: "176",
      gender: "male",
    });

    const malformedUser = {
      ...baseUser,
      firstName: undefined as unknown as string,
      lastName: undefined as unknown as string,
      email: undefined as unknown as string,
      age: Number.NaN,
      weight: 0,
      height: undefined as unknown as number,
      gender: undefined as unknown as string,
    };
    expect(createDraft(malformedUser)).toEqual({
      firstName: "",
      lastName: "",
      email: "",
      age: "",
      weight: "0",
      height: "",
      gender: "other",
    });
  });

  it("validates whitespace, boundaries, and guest email exemptions accurately", () => {
    expect(Number.isNaN(parseNumericInput("   "))).toBe(true);
    expect(parseNumericInput(" 75.5 ")).toBe(75.5);

    const validDraft = createDraft(baseUser);
    expect(validateUserDraft(validDraft, false, baseUser, t)).toBeNull();

    // Boundary minimums and maximums
    expect(
      validateUserDraft(
        { ...validDraft, age: "1", weight: "20", height: "50" },
        false,
        baseUser,
        t,
      ),
    ).toBeNull();
    expect(
      validateUserDraft(
        { ...validDraft, age: "120", weight: "500", height: "300" },
        false,
        baseUser,
        t,
      ),
    ).toBeNull();

    // Guest bypasses invalid email input
    expect(
      validateUserDraft({ ...validDraft, email: "invalid" }, true, baseUser, t),
    ).toBeNull();

    // Invalid name, email, age, weight, height
    expect(
      validateUserDraft({ ...validDraft, firstName: "   " }, false, baseUser, t),
    ).toEqual({
      title: "updateUser.ERROR_TITLE",
      message: "updateUser.ERROR_NAME",
    });
    expect(
      validateUserDraft({ ...validDraft, email: "bad-email" }, false, baseUser, t),
    ).toEqual({
      title: "updateUser.ERROR_TITLE",
      message: "updateUser.ERROR_EMAIL",
    });
    expect(
      validateUserDraft({ ...validDraft, age: "29.5" }, false, baseUser, t),
    ).toEqual({
      title: "updateUser.ERROR_TITLE",
      message: "updateUser.ERROR_AGE",
    });
    expect(
      validateUserDraft({ ...validDraft, age: "121" }, false, baseUser, t),
    ).toEqual({
      title: "updateUser.ERROR_TITLE",
      message: "updateUser.ERROR_AGE",
    });
    expect(
      validateUserDraft({ ...validDraft, weight: "19.9" }, false, baseUser, t),
    ).toEqual({
      title: "updateUser.ERROR_TITLE",
      message: "updateUser.ERROR_WEIGHT",
    });
    expect(
      validateUserDraft({ ...validDraft, height: "301" }, false, baseUser, t),
    ).toEqual({
      title: "updateUser.ERROR_TITLE",
      message: "updateUser.ERROR_HEIGHT",
    });
  });

  it("builds trimmed normalized payloads and preserves guest email", () => {
    const draft = {
      ...createDraft(baseUser),
      firstName: "  Omar ",
      lastName: " Salem ",
      email: "  NEW@Example.COM  ",
      age: " 30 ",
      weight: " 80 ",
      height: " 180 ",
    };

    expect(buildUserUpdatePayload(draft, false, baseUser)).toEqual({
      firstName: "Omar",
      lastName: "Salem",
      email: "new@example.com",
      age: 30,
      weight: 80,
      height: 180,
      gender: "male",
    });
    expect(buildUserUpdatePayload(draft, true, baseUser).email).toBe(
      baseUser.email,
    );
  });
});

describe("useUpdateUserForm", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Alert, "alert").mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("prevents concurrent double submission and guards callbacks after unmount", () => {
    let capturedCallbacks:
      | {
          onSuccess?: () => void;
          onError?: (err: Error) => void;
        }
      | undefined;
    const updateMe = jest.fn((_, options) => {
      capturedCallbacks = options;
    });

    const harness = renderFormHook({
      me: baseUser,
      isGuest: false,
      updateMe,
      updatePending: false,
    });

    let firstAccepted = false;
    let secondAccepted = true;
    act(() => {
      firstAccepted = harness.current.handleUpdate();
      secondAccepted = harness.current.handleUpdate();
    });

    expect(firstAccepted).toBe(true);
    expect(secondAccepted).toBe(false);
    expect(updateMe).toHaveBeenCalledTimes(1);

    harness.unmount();

    // Late callbacks after unmount must not navigate or alert
    capturedCallbacks?.onSuccess?.();
    capturedCallbacks?.onError?.(new Error("Late error"));
    expect(router.back).not.toHaveBeenCalled();
    expect(Alert.alert).not.toHaveBeenCalled();
  });

  it("maps duplicate email errors, clears inline errors on edit, and resyncs when me updates externally", () => {
    const updateMe = jest.fn((_, options) => {
      options?.onError?.(
        new Error("A local profile already exists for this email."),
      );
    });

    const harness = renderFormHook({
      me: baseUser,
      isGuest: false,
      updateMe,
      updatePending: false,
    });

    act(() => {
      harness.current.handleUpdate();
    });
    expect(harness.current.validationError).toEqual({
      title: "updateUser.ERROR_TITLE",
      message: "updateUser.ERROR_EMAIL_TAKEN",
    });

    act(() => {
      harness.current.updateDraft("email", "unique@example.com");
    });
    expect(harness.current.validationError).toBeNull();

    // External profile change resets draft without remounting
    harness.update({
      me: { ...baseUser, firstName: "Youssef", weight: 82 },
      isGuest: false,
      updateMe,
      updatePending: false,
    });
    expect(harness.current.draft.firstName).toBe("Youssef");
    expect(harness.current.draft.weight).toBe("82");

    harness.unmount();
  });
});
