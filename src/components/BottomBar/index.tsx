import {
  AchievementsIcon,
  FoodsIcon,
  HomeIcon,
  ProfileIcon,
  HomeFilledIcon,
  FoodsFilledIcon,
  AchievementsFilledIcon,
  ProfileFilledIcon,
  TransformationIcon,
  TransformationFilledIcon,
} from "@/src/assets/icons";
import { useColorScheme } from "nativewind";
import {
  Image,
  Pressable,
  Text,
  View,
} from "react-native";

type BottomTabBarProps = {
  state: {
    index: number;
    routes: { key: string; name: string }[];
  };
  descriptors: Record<
    string,
    { options: { tabBarLabel?: unknown; title?: string } }
  >;
  emitter: {
    emit: (event: {
      type: "tabPress";
      target: string;
      canPreventDefault: true;
    }) => { defaultPrevented: boolean };
  };
  navigateToTab: (routeKey: string) => void;
  insets: { bottom: number };
};

const ButtonIconMap = {
  "(home)": {
    active: HomeFilledIcon,
    inactive: HomeIcon,
  },
  "(foods)": {
    active: FoodsFilledIcon,
    inactive: FoodsIcon,
  },
  "(achivements)": {
    active: AchievementsFilledIcon,
    inactive: AchievementsIcon,
  },
  "(profile)": {
    active: ProfileFilledIcon,
    inactive: ProfileIcon,
  },
  "(transformation)": {
    active: TransformationFilledIcon,
    inactive: TransformationIcon,
  },
} as const;

const BottomBar = (props: BottomTabBarProps) => {
  const { state, descriptors, emitter, navigateToTab } = props;
  const { colorScheme } = useColorScheme();

  const button = (route: (typeof state.routes)[number], index: number) => {
    if (!(route.name in ButtonIconMap)) {
      return null;
    }
    const routeName = route.name as keyof typeof ButtonIconMap;
    const { options } = descriptors[route.key];
    const tabLabel =
      options.tabBarLabel !== undefined
        ? options.tabBarLabel
        : options.title !== undefined
          ? options.title
          : routeName;
    const label = typeof tabLabel === "string" ? tabLabel : routeName;

    const isFocused = state.index === index;

    const onPress = () => {
      const event = emitter.emit({
        type: "tabPress",
        target: route.key,
        canPreventDefault: true,
      });

      if (!isFocused && !event.defaultPrevented) {
        navigateToTab(route.key);
      }
    };

    return (
      <Pressable
        key={index}
        className="flex-1 items-center justify-center"
        onPress={onPress}
      >
        <Image
          tintColor={colorScheme === "dark" ? "white" : "black"}
          source={ButtonIconMap[routeName][isFocused ? "active" : "inactive"]}
          className="h-8 w-8"
        />
        <Text className="text-xs font-semibold text-black dark:text-white">
          {label}
        </Text>
      </Pressable>
    );
  };

  return (
    <>
      <View
        style={{
          paddingBottom: props.insets.bottom,
        }}
      >
        <View className="h-16 flex-row justify-between border border-b-0 border-l-0 border-r-0 border-gray-200 bg-white dark:border-gray-900 dark:bg-black">
          {state.routes.map((route, index) => button(route, index))}
        </View>
      </View>
    </>
  );
};

export default BottomBar;
