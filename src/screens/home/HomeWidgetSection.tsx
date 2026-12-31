import type { ReactNode } from "react";
import { Text, View } from "react-native";
import { useModeTokens } from "@/src/modes/useModeTokens";

export const HomeWidgetSection = ({
  testID,
  title,
  children,
}: {
  testID: string;
  title: string;
  children: ReactNode;
}) => {
  const tokens = useModeTokens();
  const titleSize = Math.max(15, Math.round(16 * tokens.fontScale));
  return (
    <View
      testID={testID}
      style={{ gap: tokens.spacing.xs, direction: tokens.direction }}
    >
      <Text
        style={{
          fontSize: titleSize,
          lineHeight: Math.round(titleSize * tokens.lineHeightScale),
          textAlign: tokens.isRTL ? "right" : "left",
        }}
        className="font-bold text-gray-900 dark:text-white"
      >
        {title}
      </Text>
      {children}
    </View>
  );
};
