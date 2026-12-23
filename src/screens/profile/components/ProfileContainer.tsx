import type { ReactNode } from "react";
import { View } from "react-native";

export type ProfileContainerProps = {
  children: ReactNode;
  testID?: string;
};

export const ProfileContainer = ({
  children,
  testID,
}: ProfileContainerProps) => {
  return (
    <View
      testID={testID}
      className="gap-2 rounded-lg bg-gray-50 p-4 dark:bg-gray-800"
    >
      {children}
    </View>
  );
};
