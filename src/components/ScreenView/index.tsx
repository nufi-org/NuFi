import { ScrollView, View } from "react-native";
import { useRef, useState } from "react";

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
  const scrollViewRef = useRef<any>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [startY, setStartY] = useState(0);
  const [scrollTop, setScrollTop] = useState(0);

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
    <View
      className="flex-1 relative bg-white dark:bg-black"
      onStartShouldSetResponder={() => true}
      onResponderGrant={(e) => {
        setIsDragging(true);
        setStartY(e.nativeEvent.pageY);
      }}
      onResponderMove={(e) => {
        if (!isDragging) return;
        const deltaY = e.nativeEvent.pageY - startY;
        const newScrollTop = Math.max(0, scrollTop - deltaY * 1.5);
        scrollViewRef.current?.scrollTo({ y: newScrollTop, animated: false });
        setScrollTop(newScrollTop);
        setStartY(e.nativeEvent.pageY);
      }}
      onResponderRelease={() => setIsDragging(false)}
      onResponderTerminate={() => setIsDragging(false)}
    >
      <ScrollView
        ref={scrollViewRef}
        bounces={bounces}
        className="flex-1"
        showsHorizontalScrollIndicator={false}
        showsVerticalScrollIndicator={false}
        contentContainerClassName={padding ? "p-4" : ""}
        onScroll={(e) => {
          setScrollTop(e.nativeEvent.contentOffset.y);
        }}
        scrollEventThrottle={16}
      >
        {children}
      </ScrollView>

      {/* Side scroll indicator bar for mouse drag support */}
      <View
        pointerEvents="none"
        className="absolute right-1 top-4 bottom-4 w-1.5 items-center justify-center opacity-40 hover:opacity-100"
      >
        <View className="h-20 w-1.5 rounded-full bg-emerald-500/60 shadow-sm" />
      </View>
    </View>
  );
};

export default ScreenView;
