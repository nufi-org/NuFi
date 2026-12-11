import { useMutation } from "@tanstack/react-query";
import { saveLocalUser, readLocalUsers } from "@/src/utils/services";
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

type ValidationRule = {
  condition: boolean;
  message: string;
};

const validateRegistration = (
  input: Registration,
  normalizedEmail: string,
): void => {
  const validationRules: ValidationRule[] = [
    {
      condition:
        !normalizedEmail ||
        !input.password ||
        !input.firstName.trim() ||
        !input.lastName.trim(),
      message: "Please fill all fields.",
    },
    {
      condition: !EMAIL_REGEX.test(normalizedEmail),
      message: "Please enter a valid email address.",
    },
    {
      condition:
        input.password.length < 8 ||
        !/[A-Z]/.test(input.password) ||
        !/[a-z]/.test(input.password),
      message:
        "Password must be at least 8 characters and include upper and lowercase letters.",
    },
    {
      condition:
        !Number.isFinite(input.height) ||
        input.height < 50 ||
        input.height > 300,
      message: "Please enter a valid height.",
    },
    {
      condition:
        !Number.isFinite(input.weight) ||
        input.weight < 20 ||
        input.weight > 500,
      message: "Please enter a valid weight.",
    },
  ];

  for (const rule of validationRules) {
    if (rule.condition) {
      throw new Error(rule.message);
    }
  }
};

const assertEmailUnique = (normalizedEmail: string): void => {
  if (
    readLocalUsers().some(
      (user) => user.email.toLocaleLowerCase() === normalizedEmail,
    )
  ) {
    throw new Error("A local profile already exists for this email.");
  }
};

const buildUserFromRegistration = (
  input: Registration,
  normalizedEmail: string,
): User => {
  const parsedBirthDate = new Date(input.birthDate);
  const age = Number.isNaN(parsedBirthDate.getTime())
    ? 0
    : Math.max(0, new Date().getFullYear() - parsedBirthDate.getFullYear());

  return {
    email: normalizedEmail,
    height: input.height,
    weight: input.weight,
    gender: input.gender,
    age,
    firstName: input.firstName.trim(),
    lastName: input.lastName.trim(),
    nutritionalNeed: {
      calories: 0,
      carbs: 0,
      protein: 0,
      fat: 0,
    },
    weightHistory: [],
  };
};

export const registerLocally = async (registration: Registration) => {
  const normalizedEmail = registration.email.trim().toLocaleLowerCase();

  validateRegistration(registration, normalizedEmail);
  assertEmailUnique(normalizedEmail);

  const user = buildUserFromRegistration(registration, normalizedEmail);

  saveLocalUser(user);
  return { data: { status: true, user } };
};

const useRegister = (registration: Registration) => {
  const { mutate, isPending, isSuccess, isError, error } = useMutation<
    Awaited<ReturnType<typeof registerLocally>>,
    Error,
    Registration
  >({
    mutationFn: registerLocally,
  });

  return {
    register: () => mutate(registration),
    isPending,
    isSuccess,
    isError,
    error,
  };
};

export default useRegister;
