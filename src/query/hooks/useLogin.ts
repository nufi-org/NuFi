import { useMutation } from "@tanstack/react-query";
import * as Crypto from "expo-crypto";
import { readLocalUsers } from "@/src/utils/services";
import Storage from "@/src/storage";
import { _queryClient } from "../QueryProvider";
import type { User } from "./useMe";

export type LoginResponse = {
  token: string;
  status: boolean;
  user: User;
};

const createLocalSessionToken = (): string => {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return `local-${Date.now()}-${globalThis.crypto.randomUUID()}`;
  }
  const bytes = Crypto.getRandomValues(new Uint8Array(16));
  const suffix = Array.from(bytes, (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  return `local-${Date.now()}-${suffix}`;
};

export const loginLocally = async ({
  email,
}: {
  email: string;
}): Promise<LoginResponse> => {
  if (!email.trim()) {
    throw new Error("Enter your email address.");
  }

  const user = readLocalUsers().find(
    (account) =>
      account.email.toLocaleLowerCase() === email.trim().toLocaleLowerCase(),
  );
  if (!user) {
    throw new Error(
      "No local profile exists for this email. Create an account first.",
    );
  }

  const token = createLocalSessionToken();
  Storage.setItem("USER", JSON.stringify(user));
  Storage.setItem("TOKEN", token);
  return { token, status: true, user };
};

const useLogin = ({
  onSuccess,
}: {
  onSuccess?: (response: LoginResponse) => void;
} = {}) => {
  const { mutate, isError, isPending, isSuccess, data, error } = useMutation<
    LoginResponse,
    Error,
    { email: string }
  >({
    mutationFn: loginLocally,
    onSuccess: (response) => {
      _queryClient.setQueryData(["me"], response.user);
      onSuccess?.(response);
    },
  });

  return { login: mutate, isError, isPending, isSuccess, data, error };
};

export { useLogin };
