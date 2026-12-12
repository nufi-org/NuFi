import { Image as ExpoImage, ImageProps } from "expo-image";
import { useColorScheme } from "nativewind";
import { useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";

const Image = (props: ImageProps) => {
  const [loaded, setLoaded] = useState(false);
  const { colorScheme } = useColorScheme();
  const sourceUri =
    typeof props.source === "object" &&
    props.source !== null &&
    "uri" in props.source
      ? props.source.uri
      : undefined;
  const hasSource =
    typeof props.source === "string"
      ? props.source.length > 0
      : typeof props.source === "number"
        ? true
        : Array.isArray(props.source)
          ? props.source.length > 0
          : Boolean(props.source && (!("uri" in props.source) || sourceUri));

  return (
    <View style={props.style}>
      {hasSource && !loaded && (
        <View
          style={[
            StyleSheet.absoluteFillObject,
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
      )}
      {hasSource ? (
        <ExpoImage
          contentFit="cover"
          onLoad={() => {
            setLoaded(true);
          }}
          onLoadEnd={() => {
            setLoaded(true);
          }}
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


