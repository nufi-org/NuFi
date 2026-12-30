import { View } from "react-native";

const SkeletonBar = ({ className }: { className: string }) => (
  <View className={`rounded-full bg-gray-200 dark:bg-gray-800 ${className}`} />
);

export const AppShellSkeleton = () => (
  <View
    testID="app-shell-skeleton"
    accessibilityElementsHidden
    importantForAccessibility="no-hide-descendants"
    className="flex-1 justify-between bg-white px-4 pb-3 pt-6 dark:bg-black"
  >
    <View className="gap-4">
      <View className="flex-row items-center justify-between">
        <SkeletonBar className="h-6 w-2/5" />
        <SkeletonBar className="h-9 w-9" />
      </View>
      <View className="gap-2.5 rounded-2xl border border-gray-100 p-4 dark:border-gray-800">
        <SkeletonBar className="h-4 w-1/3" />
        <SkeletonBar className="h-8 w-1/2" />
        <SkeletonBar className="h-3 w-2/3" />
      </View>
      <View className="gap-3">
        <View className="h-20 rounded-2xl bg-gray-100 dark:bg-gray-900" />
        <View className="h-20 rounded-2xl bg-gray-100 dark:bg-gray-900" />
      </View>
    </View>
    <View className="flex-row items-center justify-around border-t border-gray-100 pt-3 dark:border-gray-900">
      {["w-8", "w-8", "w-8", "w-8", "w-8"].map((size, index) => (
        <View key={index} className="items-center gap-1.5">
          <View className="h-6 w-6 rounded-lg bg-gray-200 dark:bg-gray-800" />
          <SkeletonBar className={`h-2 ${size}`} />
        </View>
      ))}
    </View>
  </View>
);

export default AppShellSkeleton;
