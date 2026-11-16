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

const registerLocally = async ({
  email,
  password,
  birthDate,
  height,
  weight,
  gender,
  firstName,
  lastName,
}: Registration) => {
  const normalizedEmail = email.trim().toLocaleLowerCase();
  if (!normalizedEmail || !password || !firstName.trim() || !lastName.trim()) {
    throw new Error("Please fill all fields.");
  }
  if (
    readLocalUsers().some(
      (user) => user.email.toLocaleLowerCase() === normalizedEmail,
    )
  ) {
    throw new Error("A local profile already exists for this email.");
  }

  const parsedBirthDate = new Date(birthDate);
  const age = Number.isNaN(parsedBirthDate.getTime())
    ? 0
    : Math.max(
        0,
        new Date().getFullYear() - parsedBirthDate.getFullYear(),
      );
  const user: User = {
    email: normalizedEmail,
    height,
    weight,
    gender,
    age,
    firstName: firstName.trim(),
    lastName: lastName.trim(),
    nutritionalNeed: {
      calories: 0,
      carbs: 0,
      protein: 0,
      fat: 0,
    },
    weightHistory: [],
  };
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
