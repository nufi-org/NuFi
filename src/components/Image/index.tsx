import { Image as ExpoImage, ImageProps } from "expo-image";
import { useColorScheme } from "nativewind";
import { useCallback, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";

const resolveSourceKey = (
  source: ImageProps["source"],
): string | number | null => {
  if (typeof source === "string") {
    return source.length > 0 ? source : null;
  }
  if (typeof source === "number") {
    return source;
  }
  if (Array.isArray(source)) {
    if (source.length === 0) return null;
    const first = source[0];
    return typeof first === "object" && first !== null && "uri" in first
      ? (first.uri ?? "__array__")
      : "__array__";
  }
  if (typeof source === "object" && source !== null) {
    if ("uri" in source) {
      return source.uri ? source.uri : null;
    }
    return "__object__";
  }
  return null;
};

const Image = (props: ImageProps) => {
  const { colorScheme } = useColorScheme();
  const sourceKey = resolveSourceKey(props.source);
  const [loadedSourceKey, setLoadedSourceKey] = useState<
    string | number | null
  >(null);

  const hasSource = sourceKey !== null;
  const loaded = hasSource && loadedSourceKey === sourceKey;

  const markLoaded = useCallback(() => {
    setLoadedSourceKey(sourceKey);
  }, [sourceKey]);

  return (
    <View style={props.style}>
      {hasSource && !loaded ? (
        <View
          style={[
            StyleSheet.absoluteFill,
            {
              justifyContent: "center",
              alignItems: "center",
              zIndex: 1,
            },
          ]}
        >
          <ActivityIndicator
            size="small"
            color={colorScheme === "dark" ? "white" : "black"}
          />
        </View>
      ) : null}
      {hasSource ? (
        <ExpoImage
          contentFit="cover"
          onLoad={markLoaded}
          onLoadEnd={markLoaded}
          {...props}
          style={[
            { width: "100%", height: "100%" },
            props.style,
            { opacity: loaded ? 1 : 0 },
          ]}
        />
      ) : null}
    </View>
  );
};

export default Image;
