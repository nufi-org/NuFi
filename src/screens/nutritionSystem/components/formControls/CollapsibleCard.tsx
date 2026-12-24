import { memo, useState, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

export interface CollapsibleCardProps {
  title: string;
  subtitle?: string;
  summary?: string;
  testID?: string;
  defaultExpanded?: boolean;
  expandTrigger?: string | null;
  children: ReactNode;
}

export const CollapsibleCard = memo(function CollapsibleCard({
  title,
  subtitle,
  summary,
  testID,
  defaultExpanded = false,
  expandTrigger,
  children,
}: CollapsibleCardProps) {
  const [expanded, setExpanded] = useState(
    defaultExpanded || Boolean(expandTrigger),
  );
  const [lastExpandTrigger, setLastExpandTrigger] = useState<string | null>(
    expandTrigger ?? null,
  );

  if (expandTrigger && expandTrigger !== lastExpandTrigger) {
    setLastExpandTrigger(expandTrigger);
    setExpanded(true);
  }

  const secondaryText =
    subtitle && expanded
      ? subtitle
      : summary && !expanded
        ? summary
        : null;

  return (
    <View className="rounded-2xl border border-gray-200 bg-gray-50 p-4 dark:border-zinc-800 dark:bg-zinc-900">
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={title}
        accessibilityState={{ expanded }}
        onPress={() => setExpanded((prev) => !prev)}
        className="flex-row items-center justify-between gap-2"
      >
        <View className="flex-1 gap-0.5">
          <Text className="text-base font-bold text-gray-900 dark:text-white">
            {title}
          </Text>
          {secondaryText ? (
            <Text
              numberOfLines={expanded ? undefined : 1}
              className="text-xs leading-4 text-gray-500 dark:text-gray-400"
            >
              {secondaryText}
            </Text>
          ) : null}
        </View>
        <Ionicons
          name={expanded ? "chevron-up" : "chevron-down"}
          size={18}
          color="#6B7280"
        />
      </Pressable>
      {expanded ? <View className="mt-3 gap-3">{children}</View> : null}
    </View>
  );
});
