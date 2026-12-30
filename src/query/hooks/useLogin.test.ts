import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import * as Crypto from "expo-crypto";
import { readLocalUsers } from "@/src/utils/services";
import Storage from "@/src/storage";
import type { User } from "./useMe";
import { loginLocally, useLogin } from "./useLogin";

const mockSetQueryData = jest.fn();

jest.mock("@/src/utils/services", () => ({
  readLocalUsers: jest.fn(),
}));

jest.mock("@/src/query/QueryProvider", () => ({
  _queryClient: {
    setQueryData: (...args: unknown[]) => mockSetQueryData(...args),
  },
}));

jest.mock("expo-crypto", () => ({
  getRandomValues: jest.fn(),
}));

jest.mock("@/src/storage", () => ({
  __esModule: true,
  default: {
    setItem: jest.fn(),
  },
}));

const profile: User = {
  email: "alice@example.com",
  height: 170,
  weight: 70,
  gender: "female",
  age: 30,
  firstName: "Alice",
  lastName: "Example",
  nutritionalNeed: { calories: 0, carbs: 0, protein: 0, fat: 0 },
  weightHistory: [],
};

describe("local profile selection", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("opens a matching profile by email without requesting a password", async () => {
    jest.mocked(readLocalUsers).mockReturnValue([profile]);

    await expect(loginLocally({ email: " ALICE@example.com " })).resolves.toMatchObject({
      status: true,
      user: profile,
    });

    expect(Storage.setItem).toHaveBeenCalledWith(
      "USER",
      JSON.stringify(profile),
    );
    expect(Storage.setItem).toHaveBeenCalledWith(
      "TOKEN",
      expect.stringMatching(/^local-/),
    );
  });

  it("does not open a profile when the email is not registered", async () => {
    jest.mocked(readLocalUsers).mockReturnValue([profile]);

    await expect(
      loginLocally({ email: "unknown@example.com" }),
    ).rejects.toThrow("No local profile exists");
    expect(Storage.setItem).not.toHaveBeenCalled();
  });

  it("rejects blank emails before reading local profiles", async () => {
    await expect(loginLocally({ email: "   " })).rejects.toThrow(
      "Enter your email address.",
    );
    expect(readLocalUsers).not.toHaveBeenCalled();
    expect(Storage.setItem).not.toHaveBeenCalled();
  });

  it("falls back to expo-crypto bytes when crypto.randomUUID is unavailable", async () => {
    jest.mocked(readLocalUsers).mockReturnValue([profile]);
    jest
      .mocked(Crypto.getRandomValues)
      .mockImplementation(((array: Uint8Array) => {
        array.set([0, 1, 15, 16, 255]);
        return array;
      }) as never);
    const originalCrypto = Object.getOwnPropertyDescriptor(globalThis, "crypto");
    Object.defineProperty(globalThis, "crypto", {
      configurable: true,
      value: { randomUUID: undefined },
    });
    try {
      const response = await loginLocally({ email: "alice@example.com" });
      expect(response.token).toMatch(/^local-\d+-00010f10ff0{22}$/);
      expect(Storage.setItem).toHaveBeenCalledWith("TOKEN", response.token);
    } finally {
      if (originalCrypto) {
        Object.defineProperty(globalThis, "crypto", originalCrypto);
      } else {
        delete (globalThis as { crypto?: unknown }).crypto;
      }
    }
  });
});

describe("useLogin hook", () => {
  const renderHook = (onSuccess?: (response: Awaited<ReturnType<typeof loginLocally>>) => void) => {
    let latest!: ReturnType<typeof useLogin>;
    const Harness = () => {
      latest = useLogin({ onSuccess });
      return null;
    };
    const queryClient = new QueryClient({
      defaultOptions: { mutations: { retry: false } },
    });
    let renderer!: TestRenderer.ReactTestRenderer;
    act(() => {
      renderer = TestRenderer.create(
        React.createElement(
          QueryClientProvider,
          { client: queryClient },
          React.createElement(Harness),
        ),
      );
    });
    return {
      get current() {
        return latest;
      },
      async waitFor(predicate: () => boolean) {
        for (let attempt = 0; attempt < 100; attempt += 1) {
          if (predicate()) return;
          await act(async () => {
            await new Promise((resolve) => setTimeout(resolve, 0));
          });
        }
        throw new Error("Timed out waiting for mutation state");
      },
      unmount() {
        act(() => {
          renderer.unmount();
        });
        queryClient.clear();
      },
    };
  };

  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(readLocalUsers).mockReturnValue([profile]);
  });

  it("caches the selected user and invokes the success callback", async () => {
    const onSuccess = jest.fn();
    const harness = renderHook(onSuccess);
    try {
      await act(async () => {
        harness.current.login({ email: "alice@example.com" });
      });
      await harness.waitFor(() => harness.current.isSuccess);
      expect(harness.current.data?.user).toEqual(profile);
      expect(mockSetQueryData).toHaveBeenCalledWith(["me"], profile);
      expect(onSuccess).toHaveBeenCalledWith(
        expect.objectContaining({ status: true, user: profile }),
      );
    } finally {
      harness.unmount();
    }
  });

  it("exposes mutation errors without caching a user", async () => {
    jest.mocked(readLocalUsers).mockReturnValue([]);
    const harness = renderHook();
    try {
      await act(async () => {
        harness.current.login({ email: "missing@example.com" });
      });
      await harness.waitFor(() => harness.current.isError);
      expect(harness.current.error?.message).toContain("No local profile exists");
      expect(mockSetQueryData).not.toHaveBeenCalled();
    } finally {
      harness.unmount();
    }
  });
});
