import { Text, View } from "react-native";
import type { TFunction } from "i18next";
import Button from "@/src/components/Button";
import LargeSwitch from "@/src/components/LargeSwitch";
import TextInput from "@/src/components/TextInput";
import type { UserDraft, ValidationError } from "../userDraftValidation";

type UpdateUserFormFieldsProps = {
  t: TFunction;
  draft: UserDraft;
  isGuest: boolean;
  validationError: ValidationError | null;
  isSubmitting: boolean;
  onChangeField: <K extends keyof UserDraft>(
    key: K,
    value: UserDraft[K],
  ) => void;
  onSubmit: () => void;
};

export const UpdateUserFormFields = ({
  t,
  draft,
  isGuest,
  validationError,
  isSubmitting,
  onChangeField,
  onSubmit,
}: UpdateUserFormFieldsProps) => (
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
        onChangeText={(text) => onChangeField("firstName", text)}
      />
      <TextInput
        placeholder={t("updateUser.LAST_NAME")}
        value={draft.lastName}
        autoCapitalize="words"
        onChangeText={(text) => onChangeField("lastName", text)}
      />
      {!isGuest && (
        <TextInput
          placeholder={t("updateUser.EMAIL")}
          value={draft.email}
          keyboardType="email-address"
          autoCapitalize="none"
          onChangeText={(text) => onChangeField("email", text)}
        />
      )}
      <TextInput
        placeholder={t("updateUser.AGE")}
        value={draft.age}
        keyboardType="numeric"
        postFix={t("profile.YEARS")}
        onChangeText={(text) => onChangeField("age", text)}
      />
      <TextInput
        placeholder={t("updateUser.WEIGHT")}
        value={draft.weight}
        keyboardType="decimal-pad"
        postFix={t("General.KG")}
        onChangeText={(text) => onChangeField("weight", text)}
      />
      <TextInput
        placeholder={t("updateUser.HEIGHT")}
        value={draft.height}
        keyboardType="decimal-pad"
        postFix="cm"
        onChangeText={(text) => onChangeField("height", text)}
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
        onChange={(gender) => onChangeField("gender", gender)}
      />
      {validationError ? (
        <Text className="text-sm font-medium text-red-600 dark:text-red-400">
          {validationError.message}
        </Text>
      ) : null}
      <Button
        label={t("updateUser.UPDATE_BUTTON")}
        onPress={onSubmit}
        disabled={isSubmitting}
        loading={isSubmitting}
      />
    </View>
  </View>
);
