import { ScrollView, View } from "react-native";

type ScreenViewProps = {
  children?: React.ReactNode;
  scrollable?: boolean;
  padding?: boolean;
  bounces?: boolean;
};

const ScreenView = ({
  children,
  scrollable,
  padding,
  bounces = false,
}: ScreenViewProps) => {
  if (!scrollable) {
    return (
      <View
        className={`flex-1 bg-white dark:bg-black ${padding ? "p-4" : ""}`}
      >
        {children}
      </View>
    );
  }

  return (
    <View className="relative flex-1 bg-white dark:bg-black">
      <ScrollView
        bounces={bounces}
        className="flex-1"
        showsHorizontalScrollIndicator={false}
        showsVerticalScrollIndicator={false}
        contentContainerClassName={padding ? "p-4" : ""}
      >
        {children}
      </ScrollView>
    </View>
  );
};

export default ScreenView;
