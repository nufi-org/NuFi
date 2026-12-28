import { MealTime } from "@/src/screens/home/types";
import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import DataLayoutScreen from "../DataLayoutScreen";
import { getVaultSummary, writeVaultBatch } from "../vault";

const mockStorageData = new Map<string, string>();

jest.mock("@/src/storage", () => ({
  __esModule: true,
  default: {
    getItem: (key: string) => mockStorageData.get(key),
    setItem: (key: string, value: string) => {
      mockStorageData.set(key, value);
    },
    removeItem: (key: string) => {
      mockStorageData.delete(key);
    },
    clear: () => mockStorageData.clear(),
  },
}));

jest.mock("expo-router", () => {
  const ReactActual = jest.requireActual<typeof import("react")>("react");
  return {
    router: { replace: jest.fn(), push: jest.fn(), back: jest.fn() },
    useFocusEffect: (effect: () => void | (() => void)) => {
      ReactActual.useEffect(() => effect(), [effect]);
    },
  };
});

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, params?: Record<string, unknown>) =>
      params ? `${key}:${JSON.stringify(params)}` : key,
    i18n: {
      resolvedLanguage: "en",
      language: "en",
      dir: () => "ltr",
    },
  }),
}));

jest.mock("@expo/vector-icons", () => {
  const ReactActual = jest.requireActual<typeof import("react")>("react");
  const RN = jest.requireActual<typeof import("react-native")>("react-native");
  return {
    Ionicons: (props: Record<string, unknown>) =>
      ReactActual.createElement(RN.View, props),
  };
});

jest.mock("@/src/components/ScreenView", () => {
  const ReactActual = jest.requireActual<typeof import("react")>("react");
  const RN = jest.requireActual<typeof import("react-native")>("react-native");
  return {
    __esModule: true,
    default: ({ children }: { children?: React.ReactNode }) =>
      ReactActual.createElement(RN.View, null, children),
  };
});

jest.mock("@/src/utils/scaling", () => ({
  useProportionalScale: () => ({ responsiveSize: (value: number) => value }),
}));

jest.mock("@/src/screens/customization/builtInRegistry", () => ({
  CUSTOMIZATION_SCREENS: [{ id: "home", titleKey: "home.HEADER_TITLE" }],
  getBuiltInWidgets: () => [],
  createDefaultLayout: () => [],
}));

jest.mock("../layoutManager", () => ({
  getLayoutScreenOptions: () => [],
  getPersonalLayoutSnapshotInfo: () => null,
  hasUndoSnapshot: () => false,
  resetAllLayoutsWithUndo: jest.fn(() => ({ deleted: 0, skipped: 0, failed: 0 })),
  resetScreenLayoutToDefault: jest.fn(() => ({
    deleted: 0,
    skipped: 0,
    failed: 0,
  })),
  restorePersonalLayoutSnapshot: jest.fn(() => ({
    deleted: 0,
    skipped: 0,
    failed: 0,
  })),
  savePersonalLayoutSnapshot: jest.fn(() => ({
    deleted: 0,
    skipped: 0,
    failed: 0,
  })),
  undoLayoutAction: jest.fn(() => ({ deleted: 0, skipped: 0, failed: 0 })),
}));

jest.mock("../preferencesManager", () => ({
  getPreferenceOverrideSummary: () => ({ overridden: 0, total: 4 }),
  hasPreferenceUndoSnapshot: () => false,
  resetPreferencesToDefault: jest.fn(() => ({
    deleted: 0,
    skipped: 0,
    failed: 0,
  })),
  undoPreferenceReset: jest.fn(() => ({ deleted: 0, skipped: 0, failed: 0 })),
}));

jest.mock("../logsManager", () => ({
  previewFoodLogCleanup: () => ({
    entryCount: 0,
    mealCount: 0,
    dayCount: 0,
    days: [],
    failed: 0,
  }),
  previewHistoryCleanup: () => ({
    entryCount: 0,
    mealCount: 0,
    historyCount: 0,
    dayCount: 0,
    days: [],
    failed: 0,
  }),
  previewWeightLogCleanup: () => ({
    entryCount: 0,
    dayCount: 0,
    days: [],
    failed: 0,
  }),
  deleteFoodLogSelection: jest.fn(),
  deleteHistorySelection: jest.fn(),
  deleteWeightLogSelection: jest.fn(),
  restoreAllVaultBatches: jest.fn(),
  restoreVaultBatchById: jest.fn(),
  getLocalLogCounts: () => ({ meals: 0, history: 0, weights: 0 }),
}));

jest.mock("../raceGuard", () => ({
  tryBeginDataOperation: () => true,
  endDataOperation: jest.fn(),
  prepareForDataMutation: jest.fn(),
  invalidateQueriesAfterMutation: jest.fn(),
}));

jest.mock("../accountActions", () => ({
  deleteAllEntriesKeepAccount: jest.fn(),
  finalizeDataMutation: jest.fn(),
}));

jest.mock("../factoryReset", () => ({
  performLocalFactoryReset: jest.fn(),
}));

jest.mock("../labManager", () => ({
  clearLabAndCalibrationData: jest.fn(),
}));

const findById = (
  root: TestRenderer.ReactTestInstance,
  testID: string,
): TestRenderer.ReactTestInstance =>
  root.findAll((node) => node.props?.testID === testID)[0];

const flattenText = (node: TestRenderer.ReactTestInstance): string =>
  node.children
    .map((child) =>
      typeof child === "string"
        ? child
        : child.children
          ? flattenText(child)
          : "",
    )
    .join("");

describe("DataLayoutScreen", () => {
  beforeEach(() => {
    mockStorageData.clear();
  });

  it("surfaces recoverable 7-day batches on the main entry screen and opens the recovery flow", async () => {
    writeVaultBatch({
      scope: "foodLog",
      payload: {
        meals: [
          {
            id: "vault-meal",
            mealTime: MealTime.Breakfast,
            createdAt: "2026-12-18T09:00:00.000Z",
            day: "2026-12-18",
            food: [],
          },
        ],
      },
      now: Date.now(),
    });

    let tree!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = TestRenderer.create(<DataLayoutScreen />);
    });

    const badge = findById(tree.root, "data-layout-vault-badge");
    expect(flattenText(badge)).toContain("dataLayout.recovery.badgeCount");
    expect(flattenText(badge)).toContain('"count":1');

    const openRecovery = findById(tree.root, "data-layout-open-recovery");
    await act(async () => {
      openRecovery.props.onPress();
    });

    expect(findById(tree.root, "data-layout-vault-dialog")).toBeTruthy();
    const batch = getVaultSummary(Date.now()).batches[0]!;
    expect(
      findById(tree.root, `data-layout-vault-batch-${batch.id}`),
    ).toBeTruthy();
    expect(
      findById(tree.root, `data-layout-vault-restore-${batch.id}`),
    ).toBeTruthy();

    await act(async () => {
      tree.unmount();
    });
  });


  it("surfaces favorites and custom recipe context tags on vault cards and recovery details", async () => {
    writeVaultBatch({
      scope: "allEntries",
      payload: {
        favorites: [
          {
            key: "food:apple",
            type: "food",
            itemId: "apple",
            source: "catalog",
            name: "Apple",
            energy: 52,
            protein: 0.3,
            carbohydrate: 14,
            fat: 0.2,
            tags: ["quick"],
            createdAt: 1,
            updatedAt: 1,
            usageCount: 0,
          },
        ],
        customRecipes: [{ id: "recipe-1" } as never],
      },
      now: Date.now(),
    });

    let tree!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = TestRenderer.create(<DataLayoutScreen />);
    });

    const summaryTags = findById(tree.root, "data-layout-vault-context-tags");
    expect(flattenText(summaryTags)).toContain("dataLayout.vaultContext.favorites");
    expect(flattenText(summaryTags)).toContain(
      "dataLayout.vaultContext.customRecipes",
    );

    const openRecovery = findById(tree.root, "data-layout-open-recovery");
    await act(async () => {
      openRecovery.props.onPress();
    });
    const batch = getVaultSummary(Date.now()).batches[0]!;
    expect(batch.metadata.contextTags).toEqual(["favorites", "customRecipes"]);
    expect(
      findById(tree.root, `data-layout-vault-context-${batch.id}`),
    ).toBeTruthy();
    expect(
      findById(tree.root, `data-layout-vault-context-${batch.id}-favorites`),
    ).toBeTruthy();
    expect(
      findById(
        tree.root,
        `data-layout-vault-context-${batch.id}-customRecipes`,
      ),
    ).toBeTruthy();

    await act(async () => {
      tree.unmount();
    });
  });
});
