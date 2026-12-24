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
import { getGridDimensions } from "@/src/utils/layoutGrid";

let mockSearchParams: { customize?: string } = { customize: "1" };
let latestGridProps: {
  grid?: { columns: number; rows: number };
  editMode?: boolean;
  selectedItemId?: string | null;
  onSelectItem?: (item: LayoutItem | null) => void;
  onCommitGridMove?: (
    item: LayoutItem,
    row: number,
    col: number,
    pushed: { instanceId: string; row: number; col: number }[],
    span: { colSpan: number; rowSpan: number },
  ) => boolean;
} | null = null;

const mockAddStandalone = jest.fn(async () => undefined);
const mockUpdateStandalone = jest.fn(async () => undefined);
const mockRemoveStandalone = jest.fn(async () => undefined);

jest.mock("expo-router", () => ({
  router: {
    replace: jest.fn(),
    setParams: jest.fn((p: { customize?: string }) => {
      mockSearchParams = p.customize ? { customize: p.customize } : {};
    }),
    push: jest.fn(),
    back: jest.fn(),
    canGoBack: () => false,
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

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: { defaultValue?: string }) =>
      opts?.defaultValue ?? key,
    i18n: {
      dir: () => "ltr",
      t: (key: string, opts?: { defaultValue?: string }) =>
        opts?.defaultValue ?? key,
    },
  }),
}));

jest.mock("@expo/vector-icons", () => ({
  Ionicons: "Ionicons",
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

jest.mock("@/src/utils/addonManager", () => ({
  addStandaloneAddonToScreen: (...args: unknown[]) =>
    (mockAddStandalone as (...a: unknown[]) => unknown)(...args),
  updateStandaloneAddonPlacement: (...args: unknown[]) =>
    (mockUpdateStandalone as (...a: unknown[]) => unknown)(...args),
  removeStandaloneAddonFromScreen: (...args: unknown[]) =>
    (mockRemoveStandalone as (...a: unknown[]) => unknown)(...args),
}));

jest.mock("@/src/components/GridLayout", () => {
  const ReactActual = jest.requireActual("react");
  const { View: MockView } = jest.requireActual("react-native");
  return function MockGridLayout(props: typeof latestGridProps) {
    latestGridProps = props;
    return ReactActual.createElement(MockView, {
      testID: props?.editMode ? "edge-grid-edit" : "edge-grid-normal",
    });
  };
});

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

const Harness = ({
  widgets,
  itemsOverride,
}: {
  widgets: CustomizableWidget[];
  itemsOverride?: LayoutItem[];
}) => {
  const items = useCustomizationStore((state) =>
    state.isEditing && state.draftLayouts
      ? state.draftLayouts.home
      : state.layouts.home,
  );
  return (
    <CustomizationToolbarProvider>
      <CustomizableScreenLayout
        screenId="home"
        items={itemsOverride ?? items}
        widgets={widgets}
        renderItem={(item) => <Text>{item.widgetId}</Text>}
      />
      <BottomBarHarness />
    </CustomizationToolbarProvider>
  );
};

describe("CustomizableScreenLayout edge & race characterization", () => {
  const homeWidgets = getBuiltInWidgets("home");
  let activeRenderer: TestRenderer.ReactTestRenderer | null = null;

  beforeEach(async () => {
    jest.clearAllMocks();
    mockSearchParams = { customize: "1" };
    latestGridProps = null;
    await act(async () => {
      useCustomizationStore.setState((s) => ({
        ...s,
        isEditing: false,
        draftLayouts: null,
        draftHistory: {},
      }));
      useCustomizationStore.getState().resetAllLayouts();
    });
  });

  afterEach(async () => {
    if (activeRenderer) {
      const target = activeRenderer;
      activeRenderer = null;
      await act(async () => {
        target.unmount();
      });
    }
  });

  it("wires pre-normalized grid dimensions and renders empty picker state when no widgets match screen", async () => {
    let renderer!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = TestRenderer.create(<Harness widgets={[]} />);
      activeRenderer = renderer;
    });

    expect(latestGridProps?.grid).toEqual(
      getGridDimensions(useCustomizationStore.getState().gridResolution),
    );
    expect(latestGridProps?.editMode).toBe(true);

    const addBtn = renderer.root.findByProps({
      testID: "customization-toolbar-add",
    });
    await act(async () => {
      addBtn.props.onPress();
    });
    expect(
      renderer.root.findAllByProps({ testID: "customization-add-picker-scroll" }),
    ).toHaveLength(0);
    expect(
      renderer.root.findAllByProps({
        children: "customization.addPickerEmpty",
      }).length,
    ).toBeGreaterThan(0);
  });

  it("clears toolbar and selection cleanly when edit mode exits mid-selection", async () => {
    let renderer!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = TestRenderer.create(<Harness widgets={homeWidgets} />);
      activeRenderer = renderer;
    });

    const first = useCustomizationStore.getState().draftLayouts!.home[0];
    await act(async () => {
      latestGridProps?.onSelectItem?.(first);
    });
    expect(latestGridProps?.selectedItemId).toBe(first.instanceId);
    expect(
      renderer.root.findAllByProps({ testID: "customization-item-action-bar" })
        .length,
    ).toBeGreaterThan(0);

    // Toggle edit mode off externally (e.g. route/store change during drag/selection)
    mockSearchParams = {};
    await act(async () => {
      useCustomizationStore.getState().cancelEditing();
      renderer.update(<Harness widgets={homeWidgets} />);
    });

    expect(latestGridProps?.editMode).toBe(false);
    expect(
      renderer.root.findAllByProps({ testID: "customization-item-action-bar" }),
    ).toHaveLength(0);
    expect(
      renderer.root.findAllByProps({ testID: "customization-grid-footer-clearance" }),
    ).toHaveLength(0);
  });

  it("syncs added/updated/removed standalone addons on save and alerts on sync error", async () => {
    const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(jest.fn());
    const addonWidget: CustomizableWidget = {
      ...homeWidgets[0],
      id: "edge.addon",
      titleKey: "edge.addon",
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

    let renderer!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = TestRenderer.create(
        <Harness widgets={[...homeWidgets, addonWidget]} />,
      );
      activeRenderer = renderer;
    });

    // Add standalone addon via store draft
    await act(async () => {
      useCustomizationStore.getState().addItem("home", addonWidget);
    });

    // First save succeeds and calls addStandaloneAddonToScreen
    await act(async () => {
      renderer.root
        .findByProps({ testID: "customization-toolbar-save" })
        .props.onPress();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(mockAddStandalone).toHaveBeenCalledTimes(1);
    expect(alertSpy).not.toHaveBeenCalled();

    // Re-enter edit mode, simulate failure during save
    mockSearchParams = { customize: "1" };
    mockUpdateStandalone.mockRejectedValueOnce(new Error("disk_error"));
    await act(async () => {
      renderer.update(<Harness widgets={[...homeWidgets, addonWidget]} />);
    });
    const savedAddon = useCustomizationStore
      .getState()
      .draftLayouts!.home.find((i) => i.widgetId === "edge.addon")!;
    await act(async () => {
      useCustomizationStore
        .getState()
        .moveGridItem("home", savedAddon.instanceId, 4, 2, addonWidget);
    });
    const consoleSpy = jest.spyOn(console, "error").mockImplementation(jest.fn());
    await act(async () => {
      renderer.root
        .findByProps({ testID: "customization-toolbar-save" })
        .props.onPress();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(mockUpdateStandalone).toHaveBeenCalledTimes(1);
    expect(alertSpy).toHaveBeenCalledWith(
      "customization.removeErrorTitle",
      "customization.placementError",
    );
    consoleSpy.mockRestore();
    alertSpy.mockRestore();
  });

  it("handles duplicate add alerts cleanly without crashing", async () => {
    const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(jest.fn());
    const singleWidget: CustomizableWidget = {
      ...homeWidgets[0],
      allowMultipleInstances: false,
    };

    let renderer!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = TestRenderer.create(<Harness widgets={[singleWidget]} />);
      activeRenderer = renderer;
    });

    await act(async () => {
      renderer.root
        .findByProps({ testID: "customization-toolbar-add" })
        .props.onPress();
    });
    await act(async () => {
      renderer.root
        .findByProps({ testID: `customization-add-${singleWidget.id}` })
        .props.onPress();
    });

    expect(alertSpy).toHaveBeenCalledWith(
      "customization.prefixConflict",
      "customization.conflictMessage",
      expect.arrayContaining([
        expect.objectContaining({ text: "customization.keepBoth" }),
        expect.objectContaining({ text: "customization.replace" }),
      ]),
    );
    const keepBothBtn = alertSpy.mock.calls[0][2]?.find(
      (btn) => btn.text === "customization.keepBoth",
    );
    await act(async () => {
      keepBothBtn?.onPress?.();
    });
    alertSpy.mockRestore();
  });
});
