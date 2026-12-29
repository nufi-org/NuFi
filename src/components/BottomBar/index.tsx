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
import {
  CustomizationToolbarSlot,
  useCustomizationToolbarContext,
} from "@/src/components/CustomizationToolbarHost";
import { useColorScheme } from "nativewind";
import { Image, Pressable, Text, View } from "react-native";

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
  popNestedStackToTop?: (routeKey: string) => void;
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
  "(achievements)": {
    active: AchievementsFilledIcon,
    inactive: AchievementsIcon,
  },
  "(transformation)": {
    active: TransformationFilledIcon,
    inactive: TransformationIcon,
  },
  "(profile)": {
    active: ProfileFilledIcon,
    inactive: ProfileIcon,
  },
} as const;

function resolveTabLabel(
  options: { tabBarLabel?: unknown; title?: unknown },
  routeName: string,
): string {
  const rawLabel = options.tabBarLabel ?? options.title;
  return typeof rawLabel === "string" ? rawLabel : routeName;
}

function resolveTabIconColor(isFocused: boolean, colorScheme: string | undefined): string {
  const dark = colorScheme === "dark";
  if (isFocused) return dark ? "#34d399" : "#059669";
  return dark ? "#9ca3af" : "#4b5563";
}

function resolveTabLabelClass(isFocused: boolean): string {
  if (isFocused) return "font-bold text-emerald-600 dark:text-emerald-400";
  return "font-medium text-gray-500 dark:text-gray-400";
}

function createTabPressHandler(params: {
  routeKey: string;
  isFocused: boolean;
  emitter: BottomTabBarProps["emitter"];
  navigateToTab: BottomTabBarProps["navigateToTab"];
  popNestedStackToTop?: BottomTabBarProps["popNestedStackToTop"];
}): () => void {
  const { routeKey, isFocused, emitter, navigateToTab, popNestedStackToTop } = params;
  return () => {
    const event = emitter.emit({
      type: "tabPress",
      target: routeKey,
      canPreventDefault: true,
    });
    if (event.defaultPrevented) return;
    if (!isFocused) navigateToTab(routeKey);
    else popNestedStackToTop?.(routeKey);
  };
}

const BottomBar = (props: BottomTabBarProps) => {
  const { state, descriptors, emitter, navigateToTab, popNestedStackToTop } =
    props;
  const { colorScheme } = useColorScheme();
  const toolbarContext = useCustomizationToolbarContext();
  const isEditToolbarActive = Boolean(toolbarContext?.activeToolbar);

  const button = (route: (typeof state.routes)[number], index: number) => {
    const normalizedName = route.name.replace(/\/index$/, "");
    if (!(normalizedName in ButtonIconMap)) {
      return null;
    }
    const routeName = normalizedName as keyof typeof ButtonIconMap;
    const { options } = descriptors[route.key] ?? { options: {} };
    const label = resolveTabLabel(options, routeName);
    const isFocused = state.index === index;
    const onPress = createTabPressHandler({
      routeKey: route.key,
      isFocused,
      emitter,
      navigateToTab,
      popNestedStackToTop,
    });
    const iconColor = resolveTabIconColor(isFocused, colorScheme);
    const labelClass = resolveTabLabelClass(isFocused);
    return (
      <Pressable
        key={route.key}
        accessibilityRole="button"
        accessibilityState={isFocused ? { selected: true } : {}}
        className="min-w-0 flex-1 items-center justify-center px-0.5 py-1.5"
        onPress={onPress}
      >
        <Image
          style={{ width: 22, height: 22, flexShrink: 0, tintColor: iconColor }}
          source={ButtonIconMap[routeName][isFocused ? "active" : "inactive"]}
          className="h-[22px] w-[22px]"
          resizeMode="contain"
        />
        <Text
          numberOfLines={2}
          className={`mt-1 max-w-full text-center text-[10px] leading-[12px] ${labelClass}`}
          style={{ alignSelf: "stretch" }}
        >
          {label}
        </Text>
      </Pressable>
    );
  };

  return (
    <View
      pointerEvents="box-none"
      style={{
        zIndex: 100,
        elevation: 16,
        paddingBottom: isEditToolbarActive
          ? Math.max(props.insets.bottom, 4)
          : 0,
      }}
      className="z-50 w-full bg-transparent"
    >
      <CustomizationToolbarSlot />
      {!isEditToolbarActive ? (
        <View
          style={{
            paddingBottom: Math.max(props.insets.bottom, 4),
          }}
          className="w-full bg-white shadow-lg dark:bg-black"
        >
          <View className="h-16 flex-row items-center justify-around border-t border-gray-200 bg-white px-1 dark:border-gray-800 dark:bg-black">
            {state.routes.map((route, index) => button(route, index))}
          </View>
        </View>
      ) : null}
    </View>
  );
};

export default BottomBar;
