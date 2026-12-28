import { useMutation, useQuery } from "@tanstack/react-query";
import { _queryClient } from "../QueryProvider";
import { saveUpdatedUser } from "./saveUpdatedUser";
import {
  readLocalUserList,
  readUser,
  type NutritionalNeed,
  type User,
  type WeightHistory,
} from "./userStorage";

export type { NutritionalNeed, User, WeightHistory };
export { readLocalUserList, readUser, saveUpdatedUser };

const useMe = () => {
  const {
    data: me,
    isLoading,
    isError,
  } = useQuery<User | null, Error>({
    queryKey: ["me"],
    queryFn: () => readUser() ?? null,
    staleTime: 1000 * 60 * 60 * 24,
  });

  const {
    mutate: updateMe,
    isSuccess: updateSuccess,
    isError: updateError,
    isPending: updatePending,
    error: updateErrorDetails,
  } = useMutation<User, Error, Partial<User>>({
    mutationFn: async (changes) => saveUpdatedUser(changes),
    onSuccess: (updatedUser) => {
      _queryClient.setQueryData(["me"], updatedUser);
    },
  });

  return {
    me,
    isLoading,
    isError,
    updateMe,
    updateError,
    updateSuccess,
    updatePending,
    updateErrorDetails,
  };
};

export default useMe;
