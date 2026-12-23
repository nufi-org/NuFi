import { readLocalUsers, saveLocalUser } from "@/src/utils/services";
import { useMutation } from "@tanstack/react-query";
import { useCallback, useEffect, useRef } from "react";
import type { User } from "./useMe";

type Registration = {
  email: string;
  password: string;
  birthDate: string;
  height: number;
  weight: number;
  gender: string;
  firstName: string;
  lastName: string;
};

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i;

const hasMissingRequiredFields = (
  input: Registration,
  normalizedEmail: string,
): boolean =>
  !normalizedEmail ||
  !input.password ||
  !input.firstName.trim() ||
  !input.lastName.trim();

const isValidPassword = (password: string): boolean =>
  password.length >= 8 && /[A-Z]/.test(password) && /[a-z]/.test(password);

const isWithinRange = (value: number, min: number, max: number): boolean =>
  Number.isFinite(value) && value >= min && value <= max;

const validateRegistration = (
  input: Registration,
  normalizedEmail: string,
): void => {
  if (hasMissingRequiredFields(input, normalizedEmail)) {
    throw new Error("Please fill all fields.");
  }
  if (!EMAIL_REGEX.test(normalizedEmail)) {
    throw new Error("Please enter a valid email address.");
  }
  if (!isValidPassword(input.password)) {
    throw new Error(
      "Password must be at least 8 characters and include upper and lowercase letters.",
    );
  }
  if (!isWithinRange(input.height, 50, 300)) {
    throw new Error("Please enter a valid height.");
  }
  if (!isWithinRange(input.weight, 20, 500)) {
    throw new Error("Please enter a valid weight.");
  }
};

const assertEmailUnique = (normalizedEmail: string): void => {
  const duplicate = readLocalUsers().some(
    (user) => user.email.toLocaleLowerCase() === normalizedEmail,
  );
  if (duplicate) {
    throw new Error("A local profile already exists for this email.");
  }
};

const calculateAgeFromBirthDate = (birthDate: string): number => {
  const parsedBirthDate = new Date(birthDate);
  if (Number.isNaN(parsedBirthDate.getTime())) {
    return 0;
  }
  return Math.max(0, new Date().getFullYear() - parsedBirthDate.getFullYear());
};

const buildUserFromRegistration = (
  input: Registration,
  normalizedEmail: string,
): User => ({
  email: normalizedEmail,
  height: input.height,
  weight: input.weight,
  gender: input.gender,
  age: calculateAgeFromBirthDate(input.birthDate),
  firstName: input.firstName.trim(),
  lastName: input.lastName.trim(),
  nutritionalNeed: {
    calories: 0,
    carbs: 0,
    protein: 0,
    fat: 0,
  },
  weightHistory: [],
});

export const registerLocally = async (registration: Registration) => {
  const normalizedEmail = registration.email.trim().toLocaleLowerCase();

  validateRegistration(registration, normalizedEmail);
  assertEmailUnique(normalizedEmail);

  const user = buildUserFromRegistration(registration, normalizedEmail);
  saveLocalUser(user);
  return { data: { status: true, user } };
};

const useRegister = (registration: Registration) => {
  const isSubmittingRef = useRef(false);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const { mutate, isPending, isSuccess, isError, error } = useMutation<
    Awaited<ReturnType<typeof registerLocally>>,
    Error,
    Registration
  >({
    mutationFn: registerLocally,
    onSettled: () => {
      if (isMountedRef.current) {
        isSubmittingRef.current = false;
      }
    },
  });

  const register = useCallback(() => {
    if (isPending || isSubmittingRef.current) {
      return;
    }
    isSubmittingRef.current = true;
    mutate(registration);
  }, [isPending, mutate, registration]);

  return {
    register,
    isPending,
    isSuccess,
    isError,
    error,
  };
};

export default useRegister;
