import type { ReactNode } from "react";
import { View } from "react-native";
import { useModeTokens } from "@/src/modes/useModeTokens";

export type ProfileContainerProps = {
  children: ReactNode;
  testID?: string;
};

export const ProfileContainer = ({
  children,
  testID,
}: ProfileContainerProps) => {
  const tokens = useModeTokens();
  return (
    <View
      testID={testID}
      className="rounded-lg bg-gray-50 dark:bg-gray-800"
      style={{
        gap: tokens.spacing.sm,
        padding: tokens.surfaces.shellWidgets.padding,
      }}
    >
      {children}
    </View>
  );
};
