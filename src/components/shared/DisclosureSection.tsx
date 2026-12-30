import Ionicons from "@expo/vector-icons/Ionicons";
import { useState, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";

export interface DisclosureSectionProps {
  title: string;
  children: ReactNode;
  defaultOpen?: boolean;
  testID?: string;
  toggleTestID?: string;
  contentTestID?: string;
}

export const DisclosureSection = ({
  title,
  children,
  defaultOpen = false,
  testID,
  toggleTestID,
  contentTestID,
}: DisclosureSectionProps) => {
  const [expanded, setExpanded] = useState(defaultOpen);
  const resolvedToggleTestID = toggleTestID ?? `${testID ?? "disclosure"}-toggle`;

  return (
    <View testID={testID}>
      <Pressable
        testID={resolvedToggleTestID}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel={title}
        onPress={() => setExpanded((current) => !current)}
        className="min-h-[44px] flex-row items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white px-4 py-3 active:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 active:dark:bg-gray-800"
      >
        <Text className="flex-1 text-sm font-semibold text-gray-700 dark:text-gray-200">
          {title}
        </Text>
        <Ionicons
          name={expanded ? "chevron-up" : "chevron-down"}
          size={18}
          color="#9ca3af"
        />
      </Pressable>
      {expanded ? (
        <View testID={contentTestID} className="mt-2 gap-3">
          {children}
        </View>
      ) : null}
    </View>
  );
};

export default DisclosureSection;
