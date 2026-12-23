import { useCallback, useEffect, useRef, useState } from "react";
import { Alert } from "react-native";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import type useMe from "@/src/query/hooks/useMe";
import type { User } from "@/src/query/hooks/useMe";
import {
  buildUserUpdatePayload,
  createDraft,
  getUserProfileSyncKey,
  validateUserDraft,
  type UserDraft,
  type ValidationError,
} from "./userDraftValidation";

const EMAIL_TAKEN_ERROR = "A local profile already exists for this email.";

export type UseUpdateUserFormParams = {
  me: User;
  isGuest: boolean;
  updateMe: ReturnType<typeof useMe>["updateMe"];
  updatePending: boolean;
};

export const useUpdateUserForm = ({
  me,
  isGuest,
  updateMe,
  updatePending,
}: UseUpdateUserFormParams) => {
  const { t } = useTranslation();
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

  const handleUpdate = useCallback((): boolean => {
    if (updatePending || isSubmittingRef.current) {
      return false;
    }

    const error = validateUserDraft(draft, isGuest, me, t);
    if (error) {
      setValidationError(error);
      Alert.alert(error.title, error.message);
      return false;
    }

    const payload = buildUserUpdatePayload(draft, isGuest, me);
    setValidationError(null);
    isSubmittingRef.current = true;

    try {
      updateMe(payload, {
        onSuccess: () => {
          isSubmittingRef.current = false;
          if (isMountedRef.current) {
            router.back();
          }
        },
        onError: (mutationError) => {
          isSubmittingRef.current = false;
          if (!isMountedRef.current) {
            return;
          }
          const nextError: ValidationError = {
            title: t("updateUser.ERROR_TITLE"),
            message:
              mutationError.message === EMAIL_TAKEN_ERROR
                ? t("updateUser.ERROR_EMAIL_TAKEN")
                : t("updateUser.ERROR_SAVE"),
          };
          setValidationError(nextError);
          Alert.alert(nextError.title, nextError.message);
        },
      });
    } catch {
      isSubmittingRef.current = false;
      if (isMountedRef.current) {
        const nextError: ValidationError = {
          title: t("updateUser.ERROR_TITLE"),
          message: t("updateUser.ERROR_SAVE"),
        };
        setValidationError(nextError);
        Alert.alert(nextError.title, nextError.message);
      }
      return false;
    }

    return true;
  }, [draft, isGuest, me, t, updateMe, updatePending]);

  return {
    t,
    draft,
    validationError,
    isSubmitting: updatePending,
    updateDraft,
    handleUpdate,
  };
};
