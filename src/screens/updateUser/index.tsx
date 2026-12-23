import { Text, View } from "react-native";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import Button from "@/src/components/Button";
import ScreenView from "@/src/components/ScreenView";
import useMe from "@/src/query/hooks/useMe";
import Storage from "@/src/storage";
import { UpdateUserFormFields } from "./components/UpdateUserFormFields";
import {
  useUpdateUserForm,
  type UseUpdateUserFormParams,
} from "./useUpdateUserForm";

const UpdateUserForm = (params: UseUpdateUserFormParams) => {
  const { t, draft, validationError, isSubmitting, updateDraft, handleUpdate } =
    useUpdateUserForm(params);

  return (
    <ScreenView padding scrollable>
      <UpdateUserFormFields
        t={t}
        draft={draft}
        isGuest={params.isGuest}
        validationError={validationError}
        isSubmitting={isSubmitting}
        onChangeField={updateDraft}
        onSubmit={handleUpdate}
      />
    </ScreenView>
  );
};

const UpdateUser = () => {
  const { t } = useTranslation();
  const { me, isLoading, isError, updateMe, updatePending } = useMe();
  const isGuest = Storage.getItem("IS_GUEST") === "true";

  if (isLoading) {
    return (
      <ScreenView padding>
        <View className="flex-1 items-center justify-center">
          <Text className="text-gray-700 dark:text-gray-200">
            {t("updateUser.LOADING")}
          </Text>
        </View>
      </ScreenView>
    );
  }

  if (isError || !me) {
    return (
      <ScreenView padding>
        <View className="flex-1 items-center justify-center gap-4">
          <Text className="text-center text-gray-700 dark:text-gray-200">
            {t("updateUser.PROFILE_UNAVAILABLE")}
          </Text>
          <Button label={t("General.BACK")} onPress={() => router.back()} />
        </View>
      </ScreenView>
    );
  }

  return (
    <UpdateUserForm
      me={me}
      isGuest={isGuest}
      updateMe={updateMe}
      updatePending={updatePending}
    />
  );
};

export default UpdateUser;
