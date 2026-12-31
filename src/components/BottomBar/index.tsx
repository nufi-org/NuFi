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
import { usePressFeedback } from "@/src/hooks/usePressFeedback";
import { useModeTokens } from "@/src/modes/useModeTokens";
import type { ModeTokens } from "@/src/modes/types";
import {
  prefetchRoute,
  resolveTabHref,
} from "@/src/utils/performance/routePrefetch";
import { scheduleIdleTask } from "@/src/utils/performance/scheduling";
import { useColorScheme } from "nativewind";
import { useEffect, useRef } from "react";
import { Animated, Image, Pressable, Text, View } from "react-native";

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

type TabRouteName = keyof typeof ButtonIconMap;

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

const BottomTabButton = ({
  routeName,
  routeKey,
  label,
  isFocused,
  iconColor,
  labelClass,
  tokens,
  onPress,
}: {
  routeName: TabRouteName;
  routeKey: string;
  label: string;
  isFocused: boolean;
  iconColor: string;
  labelClass: string;
  tokens: ModeTokens;
  onPress: () => void;
}) => {
  const { scale, onPressIn, onPressOut } = usePressFeedback(0.96);
  const navigation = tokens.surfaces.navigation;
  const iconSize = Math.round(22 * navigation.iconScale);
  const prefetchTarget = () => {
    prefetchRoute(resolveTabHref(routeName));
  };

  return (
    <Animated.View
      className="min-w-0 flex-1"
      style={
        tokens.reducedMotion
          ? undefined
          : { transform: [{ scale }] }
      }
    >
      <Pressable
        accessibilityRole="button"
        accessibilityState={isFocused ? { selected: true } : {}}
        className="min-w-0 flex-1 items-center justify-center"
        style={{
          minHeight: Math.max(44, navigation.itemMinHeight),
          paddingHorizontal: navigation.paddingInline,
          paddingVertical: tokens.spacing.xs,
        }}
        onPress={onPress}
        onPressIn={() => {
          prefetchTarget();
          onPressIn();
        }}
        onPressOut={onPressOut}
        onHoverIn={prefetchTarget}
      >
        <Image
          style={{
            width: iconSize,
            height: iconSize,
            flexShrink: 0,
            tintColor: iconColor,
          }}
          source={ButtonIconMap[routeName][isFocused ? "active" : "inactive"]}
          resizeMode="contain"
        />
        <Text
          numberOfLines={2}
          className={`mt-1 max-w-full text-center ${labelClass}`}
          style={{
            alignSelf: "stretch",
            fontSize: navigation.labelFontSize,
            lineHeight: navigation.labelLineHeight,
          }}
        >
          {label}
        </Text>
      </Pressable>
    </Animated.View>
  );
};

const collectNeighborTabs = (
  routes: BottomTabBarProps["state"]["routes"],
  focusedIndex: number,
): TabRouteName[] => {
  const tabNames = routes
    .map((route) => route.name.replace(/\/index$/, ""))
    .filter((name): name is TabRouteName => name in ButtonIconMap);
  const focusedName = routes[focusedIndex]?.name.replace(/\/index$/, "");
  const focusedTabIndex = tabNames.indexOf(focusedName as TabRouteName);
  if (focusedTabIndex < 0) return [];
  const neighborNames = [
    tabNames[Math.max(0, focusedTabIndex - 1)],
    tabNames[Math.min(tabNames.length - 1, focusedTabIndex + 1)],
  ];
  return Array.from(new Set(neighborNames)).filter(
    (name): name is TabRouteName => Boolean(name),
  );
};

const scheduleNeighborTabPrefetch = (
  routes: BottomTabBarProps["state"]["routes"],
  focusedIndex: number,
  isEditToolbarActive: boolean,
): (() => void) | undefined => {
  if (isEditToolbarActive) return undefined;
  const neighbors = collectNeighborTabs(routes, focusedIndex);
  if (neighbors.length === 0) return undefined;
  let cancelIdle: (() => void) | null = null;
  const delayTimer = setTimeout(() => {
    cancelIdle = scheduleIdleTask(
      () => {
        neighbors.forEach((name) => prefetchRoute(resolveTabHref(name)));
      },
      { skipWhenConstrained: true },
    );
  }, 12000);
  return () => {
    clearTimeout(delayTimer);
    cancelIdle?.();
  };
};

const BottomBar = (props: BottomTabBarProps) => {
  const { state, descriptors, emitter, navigateToTab, popNestedStackToTop } =
    props;
  const { colorScheme } = useColorScheme();
  const tokens = useModeTokens();
  const toolbarContext = useCustomizationToolbarContext();
  const isEditToolbarActive = Boolean(toolbarContext?.activeToolbar);
  const pendingRouteKeyRef = useRef<string | null>(null);
  const focusedRouteKey = state.routes[state.index]?.key;

  useEffect(
    () =>
      scheduleNeighborTabPrefetch(state.routes, state.index, isEditToolbarActive),
    [isEditToolbarActive, state.index, state.routes],
  );

  useEffect(() => {
    if (pendingRouteKeyRef.current === focusedRouteKey) {
      pendingRouteKeyRef.current = null;
    }
  }, [focusedRouteKey]);

  const button = (route: (typeof state.routes)[number], index: number) => {
    const normalizedName = route.name.replace(/\/index$/, "");
    if (!(normalizedName in ButtonIconMap)) {
      return null;
    }
    const routeName = normalizedName as TabRouteName;
    const { options } = descriptors[route.key] ?? { options: {} };
    const label = resolveTabLabel(options, routeName);
    const isFocused = state.index === index;
    const onPress = () => {
      const event = emitter.emit({
        type: "tabPress",
        target: route.key,
        canPreventDefault: true,
      });
      if (event.defaultPrevented) return;
      const pendingRouteKey = pendingRouteKeyRef.current;
      const effectivelyFocused =
        pendingRouteKey !== null ? pendingRouteKey === route.key : isFocused;
      if (!effectivelyFocused) {
        pendingRouteKeyRef.current = route.key;
        navigateToTab(route.key);
      } else {
        popNestedStackToTop?.(route.key);
      }
    };
    return (
      <BottomTabButton
        key={route.key}
        routeName={routeName}
        routeKey={route.key}
        label={label}
        isFocused={isFocused}
        iconColor={resolveTabIconColor(isFocused, colorScheme)}
        labelClass={resolveTabLabelClass(isFocused)}
        tokens={tokens}
        onPress={onPress}
      />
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
          <View
            className="flex-row items-center justify-around border-t border-gray-200 bg-white px-1 dark:border-gray-800 dark:bg-black"
            style={{ minHeight: tokens.surfaces.navigation.barMinHeight }}
          >
            {state.routes.map((route, index) => button(route, index))}
          </View>
        </View>
      ) : null}
    </View>
  );
};

export default BottomBar;
