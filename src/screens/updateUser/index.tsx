import Button from "@/src/components/Button";
import LargeSwitch from "@/src/components/LargeSwitch";
import ScreenView from "@/src/components/ScreenView";
import TextInput from "@/src/components/TextInput";
import Storage from "@/src/storage";
import useMe, { type User } from "@/src/query/hooks/useMe";
import { router } from "expo-router";
import { useState } from "react";
import { Alert, Text, View } from "react-native";
import { useTranslation } from "react-i18next";

type UserDraft = {
  firstName: string;
  lastName: string;
  email: string;
  age: string;
  weight: string;
  height: string;
  gender: string;
};

const createDraft = (user: User): UserDraft => ({
  firstName: user.firstName ?? "",
  lastName: user.lastName ?? "",
  email: user.email ?? "",
  age: String(user.age ?? ""),
  weight: String(user.weight ?? ""),
  height: String(user.height ?? ""),
  gender: user.gender ?? "other",
});

type UpdateUserFormProps = {
  me: User;
  isGuest: boolean;
  updateMe: ReturnType<typeof useMe>["updateMe"];
  updatePending: boolean;
};

const UpdateUserForm = ({
  me,
  isGuest,
  updateMe,
  updatePending,
}: UpdateUserFormProps) => {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(() => createDraft(me));

  const updateDraft = <K extends keyof UserDraft>(
    key: K,
    value: UserDraft[K],
  ) => {
    setDraft((current) => (current ? { ...current, [key]: value } : current));
  };

  type ValidationError = {
    title: string;
    message: string;
  };

  const validateUserDraft = (
    draft: UserDraft,
    isGuest: boolean,
    me: User,
    t: (key: string) => string,
  ): ValidationError | null => {
    if (!draft.firstName.trim() || !draft.lastName.trim()) {
      return {
        title: t("updateUser.ERROR_TITLE"),
        message: t("updateUser.ERROR_NAME"),
      };
    }
    const email = isGuest ? me.email : draft.email.trim().toLocaleLowerCase();
    const validEmail = isGuest || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
    if (!validEmail) {
      return {
        title: t("updateUser.ERROR_TITLE"),
        message: t("updateUser.ERROR_EMAIL"),
      };
    }
    const age = Number(draft.age);
    if (!Number.isInteger(age) || age < 1 || age > 120) {
      return {
        title: t("updateUser.ERROR_TITLE"),
        message: t("updateUser.ERROR_AGE"),
      };
    }
    const weight = Number(draft.weight);
    if (!Number.isFinite(weight) || weight < 20 || weight > 500) {
      return {
        title: t("updateUser.ERROR_TITLE"),
        message: t("updateUser.ERROR_WEIGHT"),
      };
    }
    const height = Number(draft.height);
    if (!Number.isFinite(height) || height < 50 || height > 300) {
      return {
        title: t("updateUser.ERROR_TITLE"),
        message: t("updateUser.ERROR_HEIGHT"),
      };
    }
    return null;
  };

  const handleUpdate = () => {
    const error = validateUserDraft(draft, isGuest, me, t);
    if (error) {
      Alert.alert(error.title, error.message);
      return;
    }

    const email = isGuest ? me.email : draft.email.trim().toLocaleLowerCase();
    const weight = Number(draft.weight);
    const height = Number(draft.height);
    const age = Number(draft.age);

    updateMe(
      {
        firstName: draft.firstName.trim(),
        lastName: draft.lastName.trim(),
        email,
        age,
        weight,
        height,
        gender: draft.gender,
      },
      {
        onSuccess: () => router.back(),
        onError: (error) =>
          Alert.alert(
            t("updateUser.ERROR_TITLE"),
            error.message === "A local profile already exists for this email."
              ? t("updateUser.ERROR_EMAIL_TAKEN")
              : t("updateUser.ERROR_SAVE"),
          ),
      },
    );
  };

  return (
    <ScreenView padding scrollable>
      <View className="gap-4">
        <View className="gap-2 rounded-lg bg-gray-50 p-4 dark:bg-gray-800">
          <Text className="text-lg font-bold text-black dark:text-white">
            {t("updateUser.HEADER_TITLE")}
          </Text>
          <Text className="text-sm text-gray-500 dark:text-gray-400">
            {t("updateUser.DESCRIPTION")}
          </Text>
        </View>
        <View className="gap-4 rounded-lg bg-gray-50 p-4 dark:bg-gray-800">
          <TextInput
            placeholder={t("updateUser.NAME")}
            value={draft.firstName}
            autoCapitalize="words"
            onChangeText={(text) => updateDraft("firstName", text)}
          />
          <TextInput
            placeholder={t("updateUser.LAST_NAME")}
            value={draft.lastName}
            autoCapitalize="words"
            onChangeText={(text) => updateDraft("lastName", text)}
          />
          {!isGuest && (
            <TextInput
              placeholder={t("updateUser.EMAIL")}
              value={draft.email}
              keyboardType="email-address"
              autoCapitalize="none"
              onChangeText={(text) => updateDraft("email", text)}
            />
          )}
          <TextInput
            placeholder={t("updateUser.AGE")}
            value={draft.age}
            keyboardType="numeric"
            postFix={t("profile.YEARS")}
            onChangeText={(text) => updateDraft("age", text)}
          />
          <TextInput
            placeholder={t("updateUser.WEIGHT")}
            value={draft.weight}
            keyboardType="decimal-pad"
            postFix={t("General.KG")}
            onChangeText={(text) => updateDraft("weight", text)}
          />
          <TextInput
            placeholder={t("updateUser.HEIGHT")}
            value={draft.height}
            keyboardType="decimal-pad"
            postFix="cm"
            onChangeText={(text) => updateDraft("height", text)}
          />
          <Text className="font-medium text-gray-700 dark:text-gray-200">
            {t("updateUser.GENDER")}
          </Text>
          <LargeSwitch
            options={[
              { text: t("profile.GENDER.MALE"), value: "male" },
              { text: t("profile.GENDER.FEMALE"), value: "female" },
            ]}
            selectedValue={draft.gender}
            onChange={(gender) => updateDraft("gender", gender)}
          />
          <Button
            label={t("updateUser.UPDATE_BUTTON")}
            onPress={handleUpdate}
            disabled={updatePending}
            loading={updatePending}
          />
        </View>
      </View>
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
      key={JSON.stringify(me)}
      me={me}
      isGuest={isGuest}
      updateMe={updateMe}
      updatePending={updatePending}
    />
  );
};

export default UpdateUser;
