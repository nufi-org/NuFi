import { Image as ExpoImage, ImageProps } from "expo-image";
import { useColorScheme } from "nativewind";
import { useState } from "react";
import { ActivityIndicator, View } from "react-native";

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
    <View>
      {hasSource && !loaded && (
        <View
          style={[
            props.style,
            {
              justifyContent: "center",
              alignItems: "center",
              position: "absolute",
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
          onLoad={() => {
            setLoaded(true);
          }}
          onLoadEnd={() => {
            setLoaded(true);
          }}
          {...props}
          style={[props.style, { borderRadius: 24, opacity: loaded ? 1 : 0 }]}
        />
      ) : null}
    </View>
  );
};

export default Image;
