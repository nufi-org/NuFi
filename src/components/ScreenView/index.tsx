import {
  Platform,
  ScrollView,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from "react-native";
import { createContext, useCallback, useContext, useRef } from "react";
import { useModeTokens } from "@/src/modes/useModeTokens";
import { useProportionalScale } from "@/src/utils/scaling";

export const ScreenScrollContext = createContext<
  ((deltaY: number) => number) | null
>(null);

export const useScreenScrollBy = () => useContext(ScreenScrollContext);

type ScreenViewProps = {
  children?: React.ReactNode;
  scrollable?: boolean;
  padding?: boolean;
  bounces?: boolean;
  scrollRef?: React.RefObject<ScrollViewInstance | null>;
};

const ScreenView = ({
  children,
  scrollable,
  padding,
  bounces = false,
  scrollRef: externalScrollRef,
}: ScreenViewProps) => {
  const { responsiveSize } = useProportionalScale();
  const tokens = useModeTokens();
  const paddingSize = responsiveSize(tokens.surfaces.shellWidgets.padding, {
    min: 8,
    max: 28,
  });
  const focusScrollStyle =
    Platform.OS === "web"
      ? ({ scrollPaddingBottom: tokens.surfaces.contentList.listPaddingBottom } as object)
      : undefined;
  const internalScrollRef = useRef<ScrollViewInstance>(null);
  const scrollRef = externalScrollRef ?? internalScrollRef;
  const scrollOffset = useRef(0);
  const contentHeight = useRef(0);
  const viewportHeight = useRef(0);
  const scrollBy = useCallback((deltaY: number) => {
    const maxOffset = Math.max(
      0,
      contentHeight.current - viewportHeight.current,
    );
    const nextOffset = Math.max(
      0,
      Math.min(maxOffset, scrollOffset.current + deltaY),
    );
    const actualDelta = nextOffset - scrollOffset.current;
    if (actualDelta === 0) return 0;
    scrollOffset.current = nextOffset;
    scrollRef.current?.scrollTo({ x: 0, y: nextOffset, animated: false });
    return actualDelta;
  }, [scrollRef]);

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
    <ScreenScrollContext.Provider value={scrollBy}>
      <View className="relative flex-1 bg-white dark:bg-black">
        <ScrollView
          ref={scrollRef}
          bounces={bounces}
          className="flex-1"
          style={focusScrollStyle}
          showsHorizontalScrollIndicator={false}
          showsVerticalScrollIndicator={false}
          contentContainerClassName={padding ? "p-4" : ""}
          contentContainerStyle={padding ? { padding: paddingSize } : undefined}
          onLayout={(event) => {
            viewportHeight.current = event.nativeEvent.layout.height;
          }}
          onContentSizeChange={(_width, height) => {
            contentHeight.current = height;
          }}
          onScroll={(event: NativeSyntheticEvent<NativeScrollEvent>) => {
            scrollOffset.current = event.nativeEvent.contentOffset.y;
          }}
          scrollEventThrottle={16}
        >
          {children}
        </ScrollView>
      </View>
    </ScreenScrollContext.Provider>
  );
};

export default ScreenView;
