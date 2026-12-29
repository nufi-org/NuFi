import { useCallback, useEffect, useRef, useState } from "react";
import { Alert } from "react-native";
import { router } from "expo-router";
import type { TFunction } from "i18next";
import type { User } from "@/src/query/hooks/useMe";
import {
  createDraft,
  getUserProfileSyncKey,
  type UserDraft,
  type ValidationError,
} from "./userDraftValidation";

const EMAIL_TAKEN_ERROR = "A local profile already exists for this email.";

export function useUserDraftSync(me: User, updatePending: boolean) {
  const [draft, setDraft] = useState<UserDraft>(() => createDraft(me));
  const [validationError, setValidationError] =
    useState<ValidationError | null>(null);
  const isMountedRef = useRef(true);
  const isSubmittingRef = useRef(false);
  const lastProfileKeyRef = useRef(getUserProfileSyncKey(me));
  const profileKey = getUserProfileSyncKey(me);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Re-sync draft if saved user fields change externally while not submitting
  useEffect(() => {
    if (profileKey === lastProfileKeyRef.current) {
      return;
    }
    if (isSubmittingRef.current || updatePending) {
      return;
    }
    lastProfileKeyRef.current = profileKey;
    setDraft(createDraft(me));
    setValidationError(null);
  }, [me, profileKey, updatePending]);

  const updateDraft = useCallback(
    <K extends keyof UserDraft>(key: K, value: UserDraft[K]) => {
      setDraft((current) => ({ ...current, [key]: value }));
      setValidationError(null);
    },
    [],
  );
  const beginSubmit = useCallback(() => {
    if (isSubmittingRef.current) {
      return false;
    }
    isSubmittingRef.current = true;
    return true;
  }, []);
  const endSubmit = useCallback(() => {
    isSubmittingRef.current = false;
  }, []);
  return {
    draft,
    validationError,
    setValidationError,
    isMountedRef,
    isSubmittingRef,
    updateDraft,
    beginSubmit,
    endSubmit,
  };
}

export function resolveUpdateErrorMessage(
  mutationError: { message: string },
  t: TFunction,
): string {
  return mutationError.message === EMAIL_TAKEN_ERROR
    ? t("updateUser.ERROR_EMAIL_TAKEN")
    : t("updateUser.ERROR_SAVE");
}

export function showUpdateError(params: {
  t: TFunction;
  setValidationError: (error: ValidationError) => void;
  message: string;
}) {
  const nextError: ValidationError = {
    title: params.t("updateUser.ERROR_TITLE"),
    message: params.message,
  };
  params.setValidationError(nextError);
  Alert.alert(nextError.title, nextError.message);
}

export function buildUpdateMutationCallbacks(params: {
  t: TFunction;
  isMountedRef: { current: boolean };
  isSubmittingRef: { current: boolean };
  setValidationError: (error: ValidationError) => void;
}) {
  return {
    onSuccess: () => {
      params.isSubmittingRef.current = false;
      if (params.isMountedRef.current) {
        router.back();
      }
    },
    onError: (mutationError: { message: string }) => {
      params.isSubmittingRef.current = false;
      if (!params.isMountedRef.current) {
        return;
      }
      showUpdateError({
        t: params.t,
        setValidationError: params.setValidationError,
        message: resolveUpdateErrorMessage(mutationError, params.t),
      });
    },
  };
}
