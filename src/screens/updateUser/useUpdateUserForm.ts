import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import type useMe from "@/src/query/hooks/useMe";
import type { User } from "@/src/query/hooks/useMe";
import { Alert } from "react-native";
import {
  buildUserUpdatePayload,
  validateUserDraft,
} from "./userDraftValidation";
import {
  buildUpdateMutationCallbacks,
  showUpdateError,
  useUserDraftSync,
} from "./useUpdateUserFormParts";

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
  const draftSync = useUserDraftSync(me, updatePending);

  const handleUpdate = useCallback((): boolean => {
    if (updatePending || draftSync.isSubmittingRef.current) {
      return false;
    }
    const error = validateUserDraft(draftSync.draft, isGuest, me, t);
    if (error) {
      draftSync.setValidationError(error);
      Alert.alert(error.title, error.message);
      return false;
    }
    draftSync.setValidationError(null);
    draftSync.beginSubmit();
    const callbacks = buildUpdateMutationCallbacks({
      t,
      isMountedRef: draftSync.isMountedRef,
      isSubmittingRef: draftSync.isSubmittingRef,
      setValidationError: draftSync.setValidationError,
    });
    try {
      updateMe(buildUserUpdatePayload(draftSync.draft, isGuest, me), callbacks);
    } catch {
      draftSync.endSubmit();
      if (draftSync.isMountedRef.current) {
        showUpdateError({
          t,
          setValidationError: draftSync.setValidationError,
          message: t("updateUser.ERROR_SAVE"),
        });
      }
      return false;
    }
    return true;
  }, [draftSync, isGuest, me, t, updateMe, updatePending]);

  return {
    t,
    draft: draftSync.draft,
    validationError: draftSync.validationError,
    isSubmitting: updatePending,
    updateDraft: draftSync.updateDraft,
    handleUpdate,
  };
};
