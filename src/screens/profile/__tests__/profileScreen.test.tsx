import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { Text } from "react-native";
import { _queryClient } from "@/src/query/QueryProvider";
import type { CustomizableWidget } from "@/src/screens/customization/builtInRegistry";
import Storage from "@/src/storage";
import { useAuthStore } from "@/src/store/authStore";
import type { LayoutItem } from "@/src/store/customizationStore";
import Profile, {
  ProfileItemRow,
  ProfileSection,
  useProfileActions,
} from "../index";

const mockRouterPush = jest.fn();
const mockRouterReplace = jest.fn();
const mockSetColorScheme = jest.fn();
const mockDeleteToken = jest.fn();
const mockRemoveItem = jest.fn();
const mockGetUnifiedWidgetRegistry = jest.fn();

let mockColorScheme: "light" | "dark" = "light";
let mockDir: "ltr" | "rtl" = "ltr";
let mockLayoutItems: LayoutItem[] = [];
let mockUseMeState = {
  me: { id: "user-1", firstName: "Ali" } as Record<string, unknown> | undefined,
  isLoading: false,
  isError: false,
};

jest.mock("expo-router", () => {
  const ReactRef = jest.requireActual<typeof import("react")>("react");
  return {
    router: {
      push: (target: unknown) => mockRouterPush(target),
      replace: (target: unknown) => mockRouterReplace(target),
    },
    useLocalSearchParams: () => ({}),
    useFocusEffect: (effect: () => void | (() => void)) => {
      ReactRef.useEffect(() => effect(), [effect]);
    },
  };
});

jest.mock("nativewind", () => ({
  useColorScheme: () => ({
    colorScheme: mockColorScheme,
    setColorScheme: (next: string) => mockSetColorScheme(next),
  }),
}));

jest.mock("@expo/vector-icons", () => ({
  Ionicons: () => null,
}));

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: {
      resolvedLanguage: mockDir === "rtl" ? "ar" : "en",
      language: mockDir === "rtl" ? "ar" : "en",
      dir: () => mockDir,
    },
  }),
}));

jest.mock("react-native-safe-area-context", () => ({
  SafeAreaView: ({ children }: { children?: unknown }) => children,
}));

jest.mock("@/src/query/hooks/useMe", () => ({
  __esModule: true,
  default: () => mockUseMeState,
}));

jest.mock("@/src/query/QueryProvider", () => ({
  _queryClient: {
    removeQueries: jest.fn(),
  },
}));

jest.mock("@/src/store/authStore", () => ({
  useAuthStore: (
    selector: (state: { deleteToken: () => void }) => unknown,
  ) => selector({ deleteToken: () => mockDeleteToken() }),
}));

jest.mock("@/src/store/customizationStore", () => ({
  useCustomizationStore: (
    selector: (state: {
      isEditing: boolean;
      draftLayouts: Record<string, LayoutItem[]> | null;
      layouts: Record<string, LayoutItem[]>;
      removeItem: (screenId: string, instanceId: string) => void;
    }) => unknown,
  ) =>
    selector({
      isEditing: false,
      draftLayouts: null,
      layouts: { profile: mockLayoutItems },
      removeItem: (screenId: string, instanceId: string) =>
        mockRemoveItem(screenId, instanceId),
    }),
}));

jest.mock("@/src/screens/customization/builtInRegistry", () => ({
  getUnifiedWidgetRegistry: (screenId: string) =>
    mockGetUnifiedWidgetRegistry(screenId),
}));

jest.mock("@/src/components/ScreenView", () => {
  const MockScreenView = ({ children }: { children?: unknown }) => children;
  MockScreenView.displayName = "MockScreenView";
  return { __esModule: true, default: MockScreenView };
});

jest.mock("@/src/components/InstalledAddonPlacements", () => {
  const MockInstalled = () => null;
  MockInstalled.displayName = "MockInstalledAddonPlacements";
  return { __esModule: true, default: MockInstalled };
});

jest.mock("@/src/components/DarkModeToggle", () => {
  const ReactRef = jest.requireActual<typeof import("react")>("react");
  const RN = jest.requireActual<typeof import("react-native")>("react-native");
  const MockDarkModeToggle = ({
    value,
    onChange,
  }: {
    value: boolean;
    onChange: (next: boolean) => void;
  }) =>
    ReactRef.createElement(RN.Pressable, {
      testID: "dark-mode-toggle",
      onPress: () => onChange(!value),
    });
  MockDarkModeToggle.displayName = "MockDarkModeToggle";
  return { __esModule: true, default: MockDarkModeToggle };
});

jest.mock("@/src/components/DynamicAddonRenderer", () => {
  const ReactRef = jest.requireActual<typeof import("react")>("react");
  const RN = jest.requireActual<typeof import("react-native")>("react-native");
  const MockAddon = ({
    widget,
    onHide,
  }: {
    widget: { id: string };
    onHide?: () => void;
  }) =>
    ReactRef.createElement(RN.Pressable, {
      testID: `addon-${widget.id}`,
      onPress: onHide,
    });
  MockAddon.displayName = "MockDynamicAddonRenderer";
  return { __esModule: true, default: MockAddon };
});

jest.mock("@/src/components/CustomizableScreenLayout", () => {
  const ReactRef = jest.requireActual<typeof import("react")>("react");
  const RN = jest.requireActual<typeof import("react-native")>("react-native");
  const MockCustomizableLayout = ({
    items,
    renderItem,
  }: {
    items: LayoutItem[];
    renderItem: (item: LayoutItem) => React.ReactNode;
  }) =>
    ReactRef.createElement(
      RN.View,
      { testID: "customizable-layout" },
      items.map((item) =>
        ReactRef.createElement(
          RN.View,
          { key: item.instanceId },
          renderItem(item),
        ),
      ),
    );
  MockCustomizableLayout.displayName = "MockCustomizableScreenLayout";
  return { __esModule: true, default: MockCustomizableLayout };
});

const findByTestId = (root: TestRenderer.ReactTestInstance, testID: string) =>
  root.findAll((node) => node.props?.testID === testID)[0];

const buildBuiltInWidget = (
  id: string,
  component: string,
): CustomizableWidget =>
  ({
    id,
    screenId: "profile",
    source: "builtin",
    titleKey: id,
    defaultSize: "full",
    supportedSizes: ["full"],
    integration: { component },
  }) as unknown as CustomizableWidget;

const buildLayoutItem = (
  instanceId: string,
  widgetId: string,
  order: number,
  visible = true,
): LayoutItem => ({
  instanceId,
  widgetId,
  capabilityPrefix: "profile",
  source: "builtin",
  order,
  size: "full",
  visible,
});

describe("Profile screen refactoring, useProfileActions, and ProfileItemRow", () => {
  let mountedTrees: TestRenderer.ReactTestRenderer[] = [];

  const renderElement = async (el: React.ReactElement) => {
    let tree!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = TestRenderer.create(el);
    });
    mountedTrees.push(tree);
    return tree;
  };

  beforeEach(() => {
    mockColorScheme = "light";
    mockDir = "ltr";
    mockUseMeState = {
      me: { id: "user-1", firstName: "Ali" },
      isLoading: false,
      isError: false,
    };
    mockLayoutItems = [
      buildLayoutItem("p-personal", "profile_summary.details", 0),
      buildLayoutItem("p-dark", "profile.dark_mode", 1),
      buildLayoutItem("p-nutrition", "profile.nutrition_system", 2),
      buildLayoutItem("p-hand", "profile.hand_calibration", 3),
      buildLayoutItem("p-custom", "profile.customization", 4),
      buildLayoutItem("p-lang", "profile.language", 5),
      buildLayoutItem("p-logout", "profile.logout", 6),
    ];

    Storage.clear();
    mockRouterPush.mockReset();
    mockRouterReplace.mockReset();
    mockSetColorScheme.mockReset();
    mockDeleteToken.mockReset();
    mockRemoveItem.mockReset();
    (_queryClient.removeQueries as jest.Mock).mockReset();
    mockGetUnifiedWidgetRegistry.mockReset();
    mockGetUnifiedWidgetRegistry.mockResolvedValue([
      buildBuiltInWidget("profile_summary.details", "profile.personal"),
      buildBuiltInWidget("profile.dark_mode", "profile.darkMode"),
      buildBuiltInWidget("profile.nutrition_system", "profile.nutritionSystem"),
      buildBuiltInWidget("profile.hand_calibration", "profile.handCalibration"),
      buildBuiltInWidget("profile.customization", "profile.customization"),
      buildBuiltInWidget("profile.language", "profile.language"),
      buildBuiltInWidget("profile.logout", "profile.logout"),
    ]);
  });

  afterEach(async () => {
    for (const tree of mountedTrees) {
      await act(async () => {
        tree.unmount();
      });
    }
    mountedTrees = [];
  });

  describe("useProfileActions", () => {
    const HookHarness = ({
      onCapture,
    }: {
      onCapture: (actions: ReturnType<typeof useProfileActions>) => void;
    }) => {
      const actions = useProfileActions();
      onCapture(actions);
      return null;
    };

    test("logout clears credentials and redirects authenticated user to /login", async () => {
      Storage.setItem("TOKEN", "secret-token");
      Storage.setItem("USER", JSON.stringify({ id: "user-1" }));
      Storage.setItem("IS_GUEST", "false");
      Storage.setItem("ONBOARDING_COMPLETED", "true");

      let latest!: ReturnType<typeof useProfileActions>;
      await renderElement(
        <HookHarness onCapture={(value) => (latest = value)} />,
      );

      act(() => {
        latest.logout();
      });

      expect(Storage.getItem("TOKEN")).toBeUndefined();
      expect(Storage.getItem("USER")).toBeUndefined();
      expect(Storage.getItem("ONBOARDING_COMPLETED")).toBe("true");
      expect(mockDeleteToken).toHaveBeenCalledTimes(1);
      expect(_queryClient.removeQueries).toHaveBeenCalledWith({
        queryKey: ["me"],
      });
      expect(mockRouterReplace).toHaveBeenCalledTimes(1);
      expect(mockRouterReplace).toHaveBeenCalledWith("/login");
      expect(latest.isLoggingOut).toBe(true);
    });

    test("logout clears guest flags and redirects guest user to /onboarding (no stale closure)", async () => {
      Storage.setItem("TOKEN", "guest-token");
      Storage.setItem("USER", JSON.stringify({ id: "guest" }));
      Storage.setItem("ONBOARDING_COMPLETED", "true");

      let latest!: ReturnType<typeof useProfileActions>;
      await renderElement(
        <HookHarness onCapture={(value) => (latest = value)} />,
      );

      // Update IS_GUEST after initial mount to verify logout reads fresh Storage state
      Storage.setItem("IS_GUEST", "true");

      act(() => {
        latest.logout();
      });

      expect(Storage.getItem("IS_GUEST")).toBeUndefined();
      expect(Storage.getItem("ONBOARDING_COMPLETED")).toBeUndefined();
      expect(mockRouterReplace).toHaveBeenCalledWith("/onboarding");
    });

    test("guards against concurrent double-tap logout invocations", async () => {
      let latest!: ReturnType<typeof useProfileActions>;
      await renderElement(
        <HookHarness onCapture={(value) => (latest = value)} />,
      );

      act(() => {
        latest.logout();
        latest.logout();
        latest.logout();
      });

      expect(mockDeleteToken).toHaveBeenCalledTimes(1);
      expect(mockRouterReplace).toHaveBeenCalledTimes(1);
    });

    test("resets lock if logout throws and ignores async completion after unmount", async () => {
      let resolveWidgets!: (widgets: CustomizableWidget[]) => void;
      mockGetUnifiedWidgetRegistry.mockImplementation(
        () =>
          new Promise<CustomizableWidget[]>((resolve) => {
            resolveWidgets = resolve;
          }),
      );

      let latest!: ReturnType<typeof useProfileActions>;
      const tree = await renderElement(
        <HookHarness onCapture={(value) => (latest = value)} />,
      );

      mockRouterReplace.mockImplementationOnce(() => {
        throw new Error("Navigation error");
      });

      expect(() => {
        act(() => {
          latest.logout();
        });
      }).toThrow("Navigation error");
      expect(latest.isLoggingOut).toBe(false);

      // Unmount while registry promise is still pending, then resolve cleanly
      await act(async () => {
        tree.unmount();
      });
      mountedTrees = [];

      await act(async () => {
        resolveWidgets([
          buildBuiltInWidget("profile.logout", "profile.logout"),
        ]);
      });

      act(() => {
        latest.logout();
      });
      expect(mockRouterReplace).toHaveBeenCalledTimes(2);
    });

    test("handleToggleDarkMode updates color scheme and persists COLOR_SCHEME", async () => {
      let latest!: ReturnType<typeof useProfileActions>;
      await renderElement(
        <HookHarness onCapture={(value) => (latest = value)} />,
      );

      act(() => {
        latest.handleToggleDarkMode(true);
      });
      expect(mockSetColorScheme).toHaveBeenCalledWith("dark");
      expect(Storage.getItem("COLOR_SCHEME")).toBe("dark");

      act(() => {
        latest.handleToggleDarkMode(false);
      });
      expect(mockSetColorScheme).toHaveBeenCalledWith("light");
      expect(Storage.getItem("COLOR_SCHEME")).toBe("light");
    });
  });

  describe("ProfileItemRow and ProfileSection", () => {
    test("renders navigation rows with correct headings and navigates to expected route", async () => {
      const onNavigate = jest.fn();
      const personalTree = await renderElement(
        <ProfileItemRow
          item={buildLayoutItem("p-personal", "profile_summary.details", 0)}
          descriptor={buildBuiltInWidget(
            "profile_summary.details",
            "profile.personal",
          )}
          showSettingsTitle={false}
          chevronIcon="chevron-forward"
          isDark={false}
          isLoggingOut={false}
          onNavigate={onNavigate}
          onToggleDarkMode={jest.fn()}
          onLogout={jest.fn()}
          onHideAddon={jest.fn()}
        />,
      );

      expect(
        findByTestId(personalTree.root, "profile-heading-personal"),
      ).toBeTruthy();
      act(() => {
        findByTestId(personalTree.root, "profile-row-personal").props.onPress();
      });
      expect(onNavigate).toHaveBeenCalledWith("/personalDetails");

      const nutritionTree = await renderElement(
        <ProfileItemRow
          item={buildLayoutItem("p-nutrition", "profile.nutrition_system", 1)}
          descriptor={buildBuiltInWidget(
            "profile.nutrition_system",
            "profile.nutritionSystem",
          )}
          showSettingsTitle
          chevronIcon="chevron-back"
          isDark={false}
          isLoggingOut={false}
          onNavigate={onNavigate}
          onToggleDarkMode={jest.fn()}
          onLogout={jest.fn()}
          onHideAddon={jest.fn()}
        />,
      );

      expect(
        findByTestId(nutritionTree.root, "profile-heading-settings"),
      ).toBeTruthy();
      act(() => {
        findByTestId(
          nutritionTree.root,
          "profile-row-nutrition-system",
        ).props.onPress();
      });
      expect(onNavigate).toHaveBeenCalledWith({
        pathname: "/(auth)/(tabs)/(profile)/nutritionSystem",
        params: { returnTo: "/(auth)/(tabs)/(profile)" },
      });
    });

    test("renders dark mode toggle row and propagates toggle changes", async () => {
      const onToggleDarkMode = jest.fn();
      const tree = await renderElement(
        <ProfileItemRow
          item={buildLayoutItem("p-dark", "profile.dark_mode", 1)}
          descriptor={buildBuiltInWidget(
            "profile.dark_mode",
            "profile.darkMode",
          )}
          showSettingsTitle
          chevronIcon="chevron-forward"
          isDark={false}
          isLoggingOut={false}
          onNavigate={jest.fn()}
          onToggleDarkMode={onToggleDarkMode}
          onLogout={jest.fn()}
          onHideAddon={jest.fn()}
        />,
      );

      act(() => {
        findByTestId(tree.root, "dark-mode-toggle").props.onPress();
      });
      expect(onToggleDarkMode).toHaveBeenCalledWith(true);
    });

    test("disables logout action row cleanly when isLoggingOut is true", async () => {
      const onLogout = jest.fn();
      const enabledTree = await renderElement(
        <ProfileItemRow
          item={buildLayoutItem("p-logout", "profile.logout", 6)}
          descriptor={buildBuiltInWidget("profile.logout", "profile.logout")}
          showSettingsTitle={false}
          chevronIcon="chevron-forward"
          isDark={false}
          isLoggingOut={false}
          onNavigate={jest.fn()}
          onToggleDarkMode={jest.fn()}
          onLogout={onLogout}
          onHideAddon={jest.fn()}
        />,
      );

      const logoutRow = findByTestId(enabledTree.root, "profile-row-logout");
      expect(logoutRow.props.disabled).toBe(false);
      act(() => {
        logoutRow.props.onPress();
      });
      expect(onLogout).toHaveBeenCalledTimes(1);

      const disabledTree = await renderElement(
        <ProfileItemRow
          item={buildLayoutItem("p-logout", "profile.logout", 6)}
          descriptor={buildBuiltInWidget("profile.logout", "profile.logout")}
          showSettingsTitle={false}
          chevronIcon="chevron-forward"
          isDark={false}
          isLoggingOut
          onNavigate={jest.fn()}
          onToggleDarkMode={jest.fn()}
          onLogout={onLogout}
          onHideAddon={jest.fn()}
        />,
      );

      const disabledRow = findByTestId(
        disabledTree.root,
        "profile-row-logout",
      );
      expect(disabledRow.props.disabled).toBe(true);
      const a11yNode = disabledTree.root.findAll(
        (node) => node.props?.accessibilityState?.disabled === true,
      )[0];
      expect(a11yNode).toBeTruthy();
    });

    test("renders addon widget row and routes onHide through onHideAddon", async () => {
      const onHideAddon = jest.fn();
      const addonDescriptor = {
        id: "addon.custom",
        screenId: "profile",
        source: "addon",
        titleKey: "addon.custom",
        defaultSize: "full",
        supportedSizes: ["full"],
        installedWidget: { id: "addon.custom" },
      } as unknown as CustomizableWidget;

      const tree = await renderElement(
        <ProfileItemRow
          item={{
            instanceId: "inst-addon-1",
            widgetId: "addon.custom",
            capabilityPrefix: "addon",
            source: "addon",
            order: 7,
            size: "full",
            visible: true,
          }}
          descriptor={addonDescriptor}
          showSettingsTitle={false}
          chevronIcon="chevron-forward"
          isDark={false}
          isLoggingOut={false}
          onNavigate={jest.fn()}
          onToggleDarkMode={jest.fn()}
          onLogout={jest.fn()}
          onHideAddon={onHideAddon}
        />,
      );

      act(() => {
        findByTestId(tree.root, "addon-addon.custom").props.onPress();
      });
      expect(onHideAddon).toHaveBeenCalledWith("inst-addon-1");
    });

    test("ProfileSection applies RTL alignment and renders static non-pressable row when onPress is omitted", async () => {
      mockDir = "rtl";
      const tree = await renderElement(
        <ProfileSection testID="static-section" text="Label" />,
      );
      const container = findByTestId(tree.root, "static-section");
      expect(container.props.onPress).toBeUndefined();
      const label = tree.root.findByType(Text);
      const flattenedLabelStyle = Array.isArray(label.props.style)
        ? Object.assign({}, ...label.props.style)
        : label.props.style;
      expect(flattenedLabelStyle.textAlign).toBe("right");
    });
  });

  describe("Profile screen integration", () => {
    test("renders guest banner, localized rows, and unavailable fallback action", async () => {
      Storage.setItem("IS_GUEST", "true");
      mockUseMeState = { me: undefined, isLoading: false, isError: false };

      const tree = await renderElement(<Profile />);

      expect(findByTestId(tree.root, "profile-guest-banner")).toBeTruthy();
      expect(
        findByTestId(tree.root, "profile-start-locally-btn"),
      ).toBeTruthy();
      expect(findByTestId(tree.root, "profile-heading-personal")).toBeTruthy();
      expect(findByTestId(tree.root, "profile-heading-settings")).toBeTruthy();
      expect(findByTestId(tree.root, "profile-row-customization")).toBeTruthy();

      act(() => {
        findByTestId(tree.root, "profile-row-language").props.onPress();
      });
      expect(mockRouterPush).toHaveBeenCalledWith("/language");

      act(() => {
        findByTestId(tree.root, "profile-start-locally-btn").props.onPress();
      });
      expect(mockRouterReplace).toHaveBeenCalledWith("/onboarding");

      expect(typeof useAuthStore).toBe("function");
    });
  });
});
