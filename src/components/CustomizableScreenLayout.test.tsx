import React from "react";
import { Alert, Text } from "react-native";
import TestRenderer, { act } from "react-test-renderer";
import BottomBar from "@/src/components/BottomBar";
import CustomizableScreenLayout from "@/src/components/CustomizableScreenLayout";
import { CustomizationToolbarProvider } from "@/src/components/CustomizationToolbarHost";
import {
  getBuiltInWidgets,
  type CustomizableWidget,
} from "@/src/screens/customization/builtInRegistry";
import {
  useCustomizationStore,
  type LayoutItem,
} from "@/src/store/customizationStore";
import en from "@/src/i18n/locales/en";

let mockSearchParams: { customize?: string } = { customize: "1" };
let mockDirection: "ltr" | "rtl" = "ltr";
const mockRerenders = new Set<() => void>();
const mockRouterReplace = jest.fn((href: unknown) => {
  if (typeof href === "string" && !href.includes("customize=1")) {
    mockSearchParams = {};
  } else if (
    href &&
    typeof href === "object" &&
    "params" in href &&
    (href as { params?: { customize?: string } }).params?.customize === "1"
  ) {
    mockSearchParams = { customize: "1" };
  }
  mockRerenders.forEach((trigger) => trigger());
});
const mockRouterSetParams = jest.fn((params: { customize?: string }) => {
  mockSearchParams =
    params.customize === undefined ? {} : { customize: params.customize };
  mockRerenders.forEach((trigger) => trigger());
});
const mockRouterPush = jest.fn();
const mockRouterBack = jest.fn();

jest.mock("expo-router", () => ({
  router: {
    replace: (href: unknown) => mockRouterReplace(href),
    setParams: (params: { customize?: string }) => mockRouterSetParams(params),
    push: (href: unknown) => mockRouterPush(href),
    back: () => mockRouterBack(),
  },
  useLocalSearchParams: () => mockSearchParams,
}));

jest.mock("@react-navigation/native", () => {
  const ReactActual = jest.requireActual("react");
  return {
    NavigationContext: ReactActual.createContext(null),
    CommonActions: {
      replaceParams: (params: Record<string, unknown>) => ({
        type: "REPLACE_PARAMS",
        payload: { params },
      }),
    },
    useIsFocused: () => true,
    usePreventRemove: jest.fn(),
  };
});

jest.mock("react-i18next", () => {
  const locales = jest.requireActual("@/src/i18n/locales/en").default;
  return {
    useTranslation: () => ({
      t: (key: string, options?: { defaultValue?: string; screen?: string }) => {
        if (key === "General.BACK") return "Back";
        if (key === "customization.editingScreen") {
          return `Editing ${options?.screen ?? ""}`;
        }
        if (key.startsWith("customization.screenNames.")) {
          const screenKey = key.replace("customization.screenNames.", "");
          return (
            locales.customization.screenNames[screenKey] ??
            options?.defaultValue ??
            screenKey
          );
        }
        if (key.startsWith("customization.")) {
          const subKey = key.replace("customization.", "");
          return (
            locales.customization[subKey] ?? options?.defaultValue ?? key
          );
        }
        return options?.defaultValue ?? key;
      },
      i18n: {
        dir: () => mockDirection,
        t: (key: string, options?: { defaultValue?: string }) =>
          options?.defaultValue ?? key,
      },
    }),
  };
});

jest.mock("@expo/vector-icons", () => ({
  Ionicons: () => null,
}));

jest.mock("nativewind", () => ({
  useColorScheme: () => ({ colorScheme: "light" }),
}));

jest.mock("@/src/storage", () => ({
  __esModule: true,
  default: {
    getItem: () => undefined,
    setItem: jest.fn(),
    removeItem: jest.fn(),
  },
}));

jest.mock("@/src/screens/customization/builtInRegistry", () => {
  const actual = jest.requireActual(
    "@/src/screens/customization/builtInRegistry",
  );
  return {
    ...actual,
    getUnifiedWidgetRegistry: jest.fn(async (screenId: string) =>
      actual.getBuiltInWidgets(screenId),
    ),
  };
});

jest.mock("@/src/utils/addonManager", () => ({
  removeStandaloneAddonFromScreen: jest.fn(async () => undefined),
  addStandaloneAddonToScreen: jest.fn(async () => undefined),
  updateStandaloneAddonPlacement: jest.fn(async () => undefined),
}));

jest.mock("@/src/components/GridLayout", () => {
  const ReactActual = jest.requireActual("react");
  const {
    View: MockView,
    Pressable: MockPressable,
    Text: MockText,
  } = jest.requireActual("react-native");
  return function MockGridLayout({
    items,
    editMode,
    onSelectItem,
  }: {
    items: LayoutItem[];
    editMode?: boolean;
    onSelectItem?: (item: LayoutItem | null) => void;
  }) {
    return ReactActual.createElement(
      MockView,
      {
        testID: editMode ? "mock-grid-edit" : "mock-grid-normal",
        itemsCount: items.length,
      },
      items.map((item) =>
        ReactActual.createElement(
          MockPressable,
          {
            key: item.instanceId,
            testID: `mock-select-${item.instanceId}`,
            onPress: () => onSelectItem?.(item),
          },
          ReactActual.createElement(MockText, null, item.instanceId),
        ),
      ),
    );
  };
});

const { NavigationContext } = jest.requireMock("@react-navigation/native") as {
  NavigationContext: React.Context<unknown>;
};

const createMockNav = () => {
  const leafRoute = {
    key: "home-index-key",
    name: "index",
    params: { customize: "1" } as Record<string, unknown>,
  };
  const tabRoute = {
    key: "tab-home-key",
    name: "(home)",
    params: {
      customize: "1",
      params: { customize: "1" },
    } as Record<string, unknown>,
  };

  const parentDispatch = jest.fn((action: { type?: string; payload?: { params?: Record<string, unknown> } }) => {
    if (action.type === "REPLACE_PARAMS" && action.payload?.params) {
      tabRoute.params = { ...action.payload.params };
    }
  });
  const parentNav = {
    getState: () => ({ index: 0, routes: [tabRoute] }),
    getParent: () => undefined,
    dispatch: parentDispatch,
  };

  const leafDispatch = jest.fn((action: { type?: string; payload?: { params?: Record<string, unknown> } }) => {
    if (action.type === "REPLACE_PARAMS" && action.payload?.params) {
      leafRoute.params = { ...action.payload.params };
    }
  });
  const leafNav = {
    getState: () => ({ index: 0, routes: [leafRoute] }),
    getParent: () => parentNav,
    dispatch: leafDispatch,
  };

  return { leafNav, leafRoute, tabRoute, leafDispatch, parentDispatch };
};

const BottomBarHarness = () => (
  <BottomBar
    state={{
      index: 0,
      routes: [
        { key: "r-home", name: "(home)" },
        { key: "r-foods", name: "(foods)" },
      ],
    }}
    descriptors={{
      "r-home": { options: { title: "HomeTab" } },
      "r-foods": { options: { title: "FoodsTab" } },
    }}
    emitter={{ emit: () => ({ defaultPrevented: false }) }}
    navigateToTab={jest.fn()}
    insets={{ bottom: 0 }}
  />
);

const TestHarness = ({
  nav,
  widgets,
}: {
  nav: unknown;
  widgets: CustomizableWidget[];
}) => {
  const [, setTick] = React.useState(0);
  React.useEffect(() => {
    const trigger = () => setTick((v) => v + 1);
    mockRerenders.add(trigger);
    return () => {
      mockRerenders.delete(trigger);
    };
  }, []);

  const layouts = useCustomizationStore((state) =>
    state.isEditing && state.draftLayouts
      ? state.draftLayouts.home
      : state.layouts.home,
  );

  return (
    <NavigationContext.Provider value={nav}>
      <CustomizationToolbarProvider>
        <CustomizableScreenLayout
          screenId="home"
          items={layouts}
          widgets={widgets}
          renderItem={(item) => <Text key={item.instanceId}>{item.widgetId}</Text>}
        />
        <BottomBarHarness />
      </CustomizationToolbarProvider>
    </NavigationContext.Provider>
  );
};

const hasTestId = (renderer: TestRenderer.ReactTestRenderer, testID: string) =>
  renderer.root.findAllByProps({ testID }).length > 0;

const pressButton = async (
  renderer: TestRenderer.ReactTestRenderer,
  testID: string,
) => {
  const button = renderer.root.findAllByProps({ testID })[0];
  await act(async () => {
    button.props.onPress();
    await Promise.resolve();
    await Promise.resolve();
  });
};

describe("CustomizableScreenLayout Back exit & bottom bar restoration", () => {
  const homeWidgets = getBuiltInWidgets("home");
  let activeRenderer: TestRenderer.ReactTestRenderer | null = null;

  beforeEach(async () => {
    jest.clearAllMocks();
    mockRerenders.clear();
    mockSearchParams = { customize: "1" };
    mockDirection = "ltr";
    await act(async () => {
      useCustomizationStore.setState((state) => ({
        ...state,
        isEditing: false,
        draftLayouts: null,
      }));
      useCustomizationStore.getState().resetAllLayouts();
    });
  });

  afterEach(async () => {
    if (activeRenderer) {
      const toUnmount = activeRenderer;
      activeRenderer = null;
      await act(async () => {
        toUnmount.unmount();
      });
    }
  });

  it("hides the bottom tab bar in edit mode and restores it when pressing Back with no unsaved changes", async () => {
    const mockNav = createMockNav();
    const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(jest.fn());

    let renderer!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = TestRenderer.create(
        <TestHarness nav={mockNav.leafNav} widgets={homeWidgets} />,
      );
      activeRenderer = renderer;
    });

    expect(hasTestId(renderer, "customization-edit-toolbar")).toBe(true);
    expect(
      renderer.root.findAll(
        (node) => node.type === Text && node.props.children === "HomeTab",
      ),
    ).toHaveLength(0);

    await pressButton(renderer, "customization-toolbar-back");

    expect(alertSpy).not.toHaveBeenCalled();
    expect(useCustomizationStore.getState().isEditing).toBe(false);
    expect(mockNav.leafRoute.params.customize).toBeUndefined();
    expect(mockNav.tabRoute.params.customize).toBeUndefined();
    expect(
      (mockNav.tabRoute.params.params as Record<string, unknown>).customize,
    ).toBeUndefined();
    expect(mockRouterReplace).toHaveBeenCalledWith("/(auth)/(tabs)/(home)");
    expect(mockSearchParams.customize).toBeUndefined();
    expect(hasTestId(renderer, "customization-edit-toolbar")).toBe(false);
    expect(hasTestId(renderer, "mock-grid-normal")).toBe(true);
    expect(
      renderer.root.findAll(
        (node) => node.type === Text && node.props.children === "HomeTab",
      ).length,
    ).toBeGreaterThan(0);
  });

  it("shows item actions only after selecting an item and dismisses them on deselection", async () => {
    const mockNav = createMockNav();
    let renderer!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = TestRenderer.create(
        <TestHarness nav={mockNav.leafNav} widgets={homeWidgets} />,
      );
      activeRenderer = renderer;
    });

    expect(hasTestId(renderer, "customization-item-action-bar")).toBe(false);
    const firstItem = useCustomizationStore.getState().draftLayouts!.home.find(
      (item) => item.visible,
    )!;
    const selectButton = renderer.root.findByProps({
      testID: `mock-select-${firstItem.instanceId}`,
    });
    await act(async () => selectButton.props.onPress());

    expect(hasTestId(renderer, "customization-item-action-bar")).toBe(true);
    expect(hasTestId(renderer, "customization-deselect-item")).toBe(true);

    await pressButton(renderer, "customization-deselect-item");
    expect(hasTestId(renderer, "customization-item-action-bar")).toBe(false);
  });

  it("nudges the selected item by one grid cell from the action bar", async () => {
    const nudgeWidget: CustomizableWidget = {
      ...homeWidgets[0],
      id: "nudge.test",
      titleKey: "nudge.test",
      source: "addon",
      defaultSize: "compact",
      supportedSizes: ["compact"],
      sizing: {
        defaultSize: "compact",
        supportedSizes: ["compact"],
        resizable: false,
      },
      locked: false,
      capabilities: [],
      allowMultipleInstances: true,
    };
    const added = useCustomizationStore.getState().addItem("home", nudgeWidget);
    expect(added.status).toBe("added");
    if (added.status !== "added") return;

    const mockNav = createMockNav();
    let renderer!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = TestRenderer.create(
        <TestHarness nav={mockNav.leafNav} widgets={[...homeWidgets, nudgeWidget]} />,
      );
      activeRenderer = renderer;
    });

    const selectButton = renderer.root.findByProps({
      testID: `mock-select-${added.item.instanceId}`,
    });
    await act(async () => selectButton.props.onPress());
    const before = useCustomizationStore
      .getState()
      .draftLayouts?.home.find((item) => item.instanceId === added.item.instanceId)!;

    await pressButton(renderer, "customization-nudge-right");

    const after = useCustomizationStore
      .getState()
      .draftLayouts?.home.find((item) => item.instanceId === added.item.instanceId)!;
    expect(after.col).toBe((before.col ?? 0) + 1);
    expect(after.row).toBe(before.row);

    await pressButton(renderer, "customization-nudge-up");
    expect(
      useCustomizationStore
        .getState()
        .draftLayouts?.home.find(
          (item) => item.instanceId === added.item.instanceId,
        )?.row,
    ).toBe((before.row ?? 0) - 1);
    await pressButton(renderer, "customization-nudge-down");
    await pressButton(renderer, "customization-nudge-left");
    const restored = useCustomizationStore
      .getState()
      .draftLayouts?.home.find((item) => item.instanceId === added.item.instanceId)!;
    expect(restored.row).toBe(before.row);
    expect(restored.col).toBe(before.col);
  });

  it("maps a left nudge to the leading grid column in RTL", async () => {
    mockDirection = "rtl";
    const nudgeWidget: CustomizableWidget = {
      ...homeWidgets[0],
      id: "nudge.rtl",
      titleKey: "nudge.rtl",
      source: "addon",
      defaultSize: "compact",
      supportedSizes: ["compact"],
      sizing: {
        defaultSize: "compact",
        supportedSizes: ["compact"],
        resizable: false,
      },
      locked: false,
      capabilities: [],
      allowMultipleInstances: true,
    };
    const added = useCustomizationStore.getState().addItem("home", nudgeWidget);
    expect(added.status).toBe("added");
    if (added.status !== "added") return;
    const mockNav = createMockNav();
    let renderer!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = TestRenderer.create(
        <TestHarness nav={mockNav.leafNav} widgets={[...homeWidgets, nudgeWidget]} />,
      );
      activeRenderer = renderer;
    });

    await act(async () => {
      renderer.root
        .findByProps({ testID: `mock-select-${added.item.instanceId}` })
        .props.onPress();
    });
    const before = useCustomizationStore
      .getState()
      .draftLayouts?.home.find((item) => item.instanceId === added.item.instanceId)!;
    await pressButton(renderer, "customization-nudge-left");
    const after = useCustomizationStore
      .getState()
      .draftLayouts?.home.find((item) => item.instanceId === added.item.instanceId)!;
    expect(after.col).toBe((before.col ?? 0) + 1);
  });

  it("prompts on Back with unsaved changes and supports Keep editing, Discard & Exit, and Save & Exit", async () => {
    const mockNav = createMockNav();
    const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(jest.fn());

    let renderer!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = TestRenderer.create(
        <TestHarness nav={mockNav.leafNav} widgets={homeWidgets} />,
      );
      activeRenderer = renderer;
    });

    const firstItem = useCustomizationStore.getState().draftLayouts!.home[0];
    await act(async () => {
      useCustomizationStore
        .getState()
        .toggleVisibility("home", firstItem.instanceId);
    });

    await pressButton(renderer, "customization-toolbar-back");
    expect(alertSpy).toHaveBeenCalledTimes(1);

    const buttons = alertSpy.mock.calls[0][2]!;
    const keepEditingBtn = buttons.find(
      (b) => b.text === en.customization.keepEditing,
    );
    const discardBtn = buttons.find(
      (b) => b.text === en.customization.discardAndExit,
    );

    await act(async () => {
      keepEditingBtn?.onPress?.();
    });
    expect(mockSearchParams.customize).toBe("1");
    expect(useCustomizationStore.getState().isEditing).toBe(true);
    expect(hasTestId(renderer, "customization-edit-toolbar")).toBe(true);

    await act(async () => {
      discardBtn?.onPress?.();
      await Promise.resolve();
    });
    expect(useCustomizationStore.getState().isEditing).toBe(false);
    expect(useCustomizationStore.getState().layouts.home[0].visible).toBe(
      firstItem.visible,
    );
    expect(mockSearchParams.customize).toBeUndefined();
    expect(hasTestId(renderer, "customization-edit-toolbar")).toBe(false);
    expect(
      renderer.root.findAll(
        (node) => node.type === Text && node.props.children === "HomeTab",
      ).length,
    ).toBeGreaterThan(0);

    // Re-enter edit mode to verify Save & Exit commits changes and exits cleanly
    await act(async () => {
      mockRouterReplace({
        pathname: "/(auth)/(tabs)/(home)",
        params: { customize: "1" },
      });
    });
    expect(hasTestId(renderer, "customization-edit-toolbar")).toBe(true);

    await act(async () => {
      useCustomizationStore
        .getState()
        .toggleVisibility("home", firstItem.instanceId);
    });

    alertSpy.mockClear();
    await pressButton(renderer, "customization-toolbar-back");
    expect(alertSpy).toHaveBeenCalledTimes(1);
    const saveAndExitBtn = alertSpy.mock.calls[0][2]!.find(
      (b) => b.text === en.customization.saveAndExit,
    );

    await act(async () => {
      saveAndExitBtn?.onPress?.();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(useCustomizationStore.getState().isEditing).toBe(false);
    expect(useCustomizationStore.getState().layouts.home[0].visible).toBe(
      !firstItem.visible,
    );
    expect(mockSearchParams.customize).toBeUndefined();
    expect(hasTestId(renderer, "customization-edit-toolbar")).toBe(false);
    expect(
      renderer.root.findAll(
        (node) => node.type === Text && node.props.children === "HomeTab",
      ).length,
    ).toBeGreaterThan(0);
  });

  it("exits cleanly and restores bottom tab bar via Cancel and Save toolbar buttons", async () => {
    const mockNav = createMockNav();
    let renderer!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = TestRenderer.create(
        <TestHarness nav={mockNav.leafNav} widgets={homeWidgets} />,
      );
      activeRenderer = renderer;
    });

    await pressButton(renderer, "customization-toolbar-cancel");
    expect(useCustomizationStore.getState().isEditing).toBe(false);
    expect(mockSearchParams.customize).toBeUndefined();
    expect(hasTestId(renderer, "customization-edit-toolbar")).toBe(false);

    await act(async () => {
      mockRouterReplace({
        pathname: "/(auth)/(tabs)/(home)",
        params: { customize: "1" },
      });
    });
    expect(hasTestId(renderer, "customization-edit-toolbar")).toBe(true);

    await pressButton(renderer, "customization-toolbar-save");
    expect(useCustomizationStore.getState().isEditing).toBe(false);
    expect(mockSearchParams.customize).toBeUndefined();
    expect(hasTestId(renderer, "customization-edit-toolbar")).toBe(false);
    expect(
      renderer.root.findAll(
        (node) => node.type === Text && node.props.children === "HomeTab",
      ).length,
    ).toBeGreaterThan(0);
  });
});
