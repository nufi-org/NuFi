import { translateText } from "@/src/i18n";
import { Text, View } from "react-native";

type RegisterPersonalProps = {
  name: string;
  lastName: string;
};

const RegisterReview = ({ name, lastName }: RegisterPersonalProps) => {
  return (
    <View className="flex-1 gap-4">
      <Text className="text-2xl font-bold dark:color-white">
        {translateText("Hey ")}
        {name} {lastName}
        {translateText("! 🎉 ")}
      </Text>
      <Text className="text-md dark:text-gray-300">
        {translateText(
          "You're about to start your journey with EatInside! 🚀 ",
        )}
      </Text>
      <Text className="text-sm dark:text-gray-300">
        {translateText(
          "This creates a local profile only; it does not create a cloud account or upload your profile. Your meals and measurements stay on this device. Food-photo analysis is separate: when you choose to analyze a photo, that image is sent to the AI service. ",
        )}
      </Text>

      <Text className="text-md font-semibold dark:text-gray-300">
        {translateText(
          "By registering to EatInside, you agree to our Terms of Service and Privacy Policy. 🤝 ",
        )}
      </Text>
    </View>
  );
};

export default RegisterReview;
