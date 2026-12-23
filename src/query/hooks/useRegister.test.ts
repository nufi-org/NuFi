import { readLocalUsers, saveLocalUser } from "@/src/utils/services";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import type { User } from "./useMe";
import useRegister, { registerLocally } from "./useRegister";

jest.mock("@/src/utils/services", () => ({
  readLocalUsers: jest.fn(),
  saveLocalUser: jest.fn(),
}));

const baseRegistration = {
  email: "Alice@Example.COM",
  password: "Str0ngPass",
  birthDate: "1996-05-15",
  height: 170,
  weight: 70,
  gender: "female",
  firstName: " Alice ",
  lastName: " Example ",
};

const expectedAge = new Date().getFullYear() - 1996;

const expectedUser: User = {
  email: "alice@example.com",
  height: 170,
  weight: 70,
  gender: "female",
  age: expectedAge,
  firstName: "Alice",
  lastName: "Example",
  nutritionalNeed: { calories: 0, carbs: 0, protein: 0, fat: 0 },
  weightHistory: [],
};

describe("registerLocally", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (readLocalUsers as jest.Mock).mockReturnValue([]);
  });

  it("يسجل المستخدم بنجاح مع تطبيع البريد وإزالة مسافات الأسماء", async () => {
    const result = await registerLocally(baseRegistration);
    expect(result).toEqual({ data: { status: true, user: expectedUser } });
    expect(saveLocalUser).toHaveBeenCalledWith(expectedUser);
  });

  it("يحسب العمر بناءً على سنة الميلاد", async () => {
    await registerLocally({ ...baseRegistration, birthDate: "1990-01-01" });
    const savedUser = (saveLocalUser as jest.Mock).mock.calls[0][0] as User;
    expect(savedUser.age).toBe(new Date().getFullYear() - 1990);
  });

  it("يعيد العمر صفرًا عند تاريخ ميلاد غير صالح", async () => {
    await registerLocally({ ...baseRegistration, birthDate: "not-a-date" });
    const savedUser = (saveLocalUser as jest.Mock).mock.calls[0][0] as User;
    expect(savedUser.age).toBe(0);
  });

  it("يرفض الحقول الناقصة", async () => {
    await expect(
      registerLocally({ ...baseRegistration, email: "", firstName: "" }),
    ).rejects.toThrow("Please fill all fields.");
  });

  it("يرفض صيغة البريد غير الصالحة", async () => {
    await expect(
      registerLocally({ ...baseRegistration, email: "not-an-email" }),
    ).rejects.toThrow("Please enter a valid email address.");
  });

  it("يرفض كلمة المرور الضعيفة", async () => {
    await expect(
      registerLocally({ ...baseRegistration, password: "weak" }),
    ).rejects.toThrow(
      "Password must be at least 8 characters and include upper and lowercase letters.",
    );
  });

  it("يرفض الطول غير الصالح", async () => {
    await expect(
      registerLocally({ ...baseRegistration, height: 10 }),
    ).rejects.toThrow("Please enter a valid height.");
  });

  it("يرفض الوزن غير الصالح", async () => {
    await expect(
      registerLocally({ ...baseRegistration, weight: 5 }),
    ).rejects.toThrow("Please enter a valid weight.");
  });

  it("يرفض البريد المسجل مسبقًا محليًا", async () => {
    (readLocalUsers as jest.Mock).mockReturnValue([
      { ...expectedUser, email: "ALICE@EXAMPLE.COM" },
    ]);
    await expect(registerLocally(baseRegistration)).rejects.toThrow(
      "A local profile already exists for this email.",
    );
  });

  it("يحافظ على أولوية رسائل الأخطاء (أول خطأ يُرفع)", async () => {
    await expect(
      registerLocally({ ...baseRegistration, email: "", password: "weak" }),
    ).rejects.toThrow("Please fill all fields.");
  });
});

describe("useRegister double-submit protection", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (readLocalUsers as jest.Mock).mockReturnValue([]);
  });

  it("ignores concurrent duplicate calls to register() until settled", async () => {
    let latestApi: ReturnType<typeof useRegister> | null = null;
    const Harness = () => {
      latestApi = useRegister(baseRegistration);
      return null;
    };

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    let renderer!: TestRenderer.ReactTestRenderer;

    await act(async () => {
      renderer = TestRenderer.create(
        React.createElement(
          QueryClientProvider,
          { client: queryClient },
          React.createElement(Harness),
        ),
      );
    });

    await act(async () => {
      latestApi?.register();
      latestApi?.register();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });

    expect(saveLocalUser).toHaveBeenCalledTimes(1);

    await act(async () => {
      latestApi?.register();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });

    expect(saveLocalUser).toHaveBeenCalledTimes(2);

    await act(async () => {
      renderer.unmount();
    });
    queryClient.clear();
  });
});
