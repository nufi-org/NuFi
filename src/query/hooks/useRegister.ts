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

type PreparedRegistration = Registration & {
  normalizedEmail: string;
};

const isValidEmail = (value: string): boolean => {
  const at = value.indexOf("@");
  const dot = value.lastIndexOf(".");
  return at > 0 && dot > at + 1 && dot < value.length - 1 && !/\s/.test(value);
};

const assertCondition = (condition: boolean, message: string): void => {
  if (!condition) {
    throw new Error(message);
  }
};

const isValidPassword = (password: string): boolean =>
  password.length >= 8 && /[A-Z]/.test(password) && /[a-z]/.test(password);

const isWithinRange = (value: number, min: number, max: number): boolean =>
  Number.isFinite(value) && value >= min && value <= max;

const prepareRegistration = (input: Registration): PreparedRegistration => ({
  ...input,
  normalizedEmail: input.email.trim().toLocaleLowerCase(),
});

const validateCredentials = (prepared: PreparedRegistration): void => {
  const hasRequiredFields = Boolean(
    prepared.normalizedEmail &&
      prepared.password &&
      prepared.firstName.trim() &&
      prepared.lastName.trim(),
  );
  assertCondition(hasRequiredFields, "Please fill all fields.");
  assertCondition(
    isValidEmail(prepared.normalizedEmail),
    "Please enter a valid email address.",
  );
  assertCondition(
    isValidPassword(prepared.password),
    "Password must be at least 8 characters and include upper and lowercase letters.",
  );
};

const validateMeasurements = (prepared: PreparedRegistration): void => {
  assertCondition(
    isWithinRange(prepared.height, 50, 300),
    "Please enter a valid height.",
  );
  assertCondition(
    isWithinRange(prepared.weight, 20, 500),
    "Please enter a valid weight.",
  );
};

const assertEmailUnique = (normalizedEmail: string): void => {
  const duplicate = readLocalUsers().some(
    (user) => user.email.toLocaleLowerCase() === normalizedEmail,
  );
  assertCondition(
    !duplicate,
    "A local profile already exists for this email.",
  );
};

const calculateAgeFromBirthDate = (birthDate: string): number => {
  const parsedBirthDate = new Date(birthDate);
  if (Number.isNaN(parsedBirthDate.getTime())) {
    return 0;
  }
  return Math.max(0, new Date().getFullYear() - parsedBirthDate.getFullYear());
};

const buildUserFromRegistration = (prepared: PreparedRegistration): User => ({
  email: prepared.normalizedEmail,
  height: prepared.height,
  weight: prepared.weight,
  gender: prepared.gender,
  age: calculateAgeFromBirthDate(prepared.birthDate),
  firstName: prepared.firstName.trim(),
  lastName: prepared.lastName.trim(),
  nutritionalNeed: {
    calories: 0,
    carbs: 0,
    protein: 0,
    fat: 0,
  },
  weightHistory: [],
});

export const registerLocally = async (registration: Registration) => {
  const prepared = prepareRegistration(registration);

  validateCredentials(prepared);
  validateMeasurements(prepared);
  assertEmailUnique(prepared.normalizedEmail);

  const user = buildUserFromRegistration(prepared);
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
