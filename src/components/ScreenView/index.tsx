import { ScrollView, View } from "react-native";
import { useProportionalScale } from "@/src/utils/scaling";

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
  const { responsiveSize } = useProportionalScale();
  const paddingSize = responsiveSize(16, { min: 12, max: 20 });

  if (!scrollable) {
    return (
      <View
        className={`flex-1 bg-white dark:bg-black ${padding ? "p-4" : ""}`}
        style={padding ? { padding: paddingSize } : undefined}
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
        contentContainerStyle={padding ? { padding: paddingSize } : undefined}
      >
        {children}
      </ScrollView>
    </View>
  );
};

export default ScreenView;
