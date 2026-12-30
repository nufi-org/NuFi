import { Image as ExpoImage, ImageProps, type ImageSource } from "expo-image";
import { useColorScheme } from "nativewind";
import { useCallback, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";

const resolveObjectSourceKey = (source: object): string | null => {
  if ("uri" in source) {
    return typeof source.uri === "string" && source.uri.length > 0
      ? source.uri
      : null;
  }
  return "__object__";
};

const resolveArraySourceKey = (
  sources: (string | ImageSource)[],
): string | null => {
  if (sources.length === 0) return null;
  const first = sources[0];
  if (typeof first === "string") return first || null;
  if (typeof first === "object" && first !== null) {
    return resolveObjectSourceKey(first) ?? "__array__";
  }
  return "__array__";
};

const resolveSourceKey = (
  source: ImageProps["source"],
): string | number | null => {
  if (typeof source === "string") return source || null;
  if (typeof source === "number") return source;
  if (Array.isArray(source)) return resolveArraySourceKey(source);
  if (typeof source === "object" && source !== null) {
    return resolveObjectSourceKey(source);
  }
  return null;
};

const ImageLoadingOverlay = ({ isDark }: { isDark: boolean }) => (
  <View
    style={[
      StyleSheet.absoluteFill,
      { justifyContent: "center", alignItems: "center", zIndex: 1 },
    ]}
  >
    <ActivityIndicator size="small" color={isDark ? "white" : "black"} />
  </View>
);

const Image = (props: ImageProps) => {
  const {
    cachePolicy = "memory-disk",
    transition = 120,
    ...imageProps
  } = props;
  const { colorScheme } = useColorScheme();
  const sourceKey = resolveSourceKey(props.source);
  const [loadedSourceKey, setLoadedSourceKey] = useState<
    string | number | null
  >(null);

  const markLoaded = useCallback(() => {
    setLoadedSourceKey(sourceKey);
  }, [sourceKey]);

  if (sourceKey === null) {
    return <View style={props.style} />;
  }

  const loaded = loadedSourceKey === sourceKey;

  return (
    <View style={props.style}>
      {loaded ? null : <ImageLoadingOverlay isDark={colorScheme === "dark"} />}
      <ExpoImage
        contentFit="cover"
        cachePolicy={cachePolicy}
        transition={transition}
        onLoad={markLoaded}
        onLoadEnd={markLoaded}
        {...imageProps}
        style={[
          { width: "100%", height: "100%" },
          props.style,
          { opacity: loaded ? 1 : 0 },
        ]}
      />
    </View>
  );
};

export default Image;
