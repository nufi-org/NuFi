import type { TFunction } from "i18next";
import {
  buildStoreItemDetailRows,
  resolveConnectionLabel,
  resolveSafeIconName,
  resolveSizeLabel,
} from "./storeItemDetailsModalModel";

jest.mock("@expo/vector-icons", () => ({
  Ionicons: {
    glyphMap: {
      "cube-outline": 1,
      "restaurant-outline": 2,
    },
  },
}));

const t = jest.fn((key: string, params?: Record<string, unknown>) =>
  params ? `${key}:${JSON.stringify(params)}` : key,
) as unknown as TFunction;

describe("storeItemDetailsModalModel", () => {
  it("validates Ionicons names with a safe fallback", () => {
    expect(resolveSafeIconName("restaurant-outline")).toBe(
      "restaurant-outline",
    );
    expect(resolveSafeIconName(undefined)).toBe("cube-outline");
    expect(resolveSafeIconName("unknown-icon")).toBe("cube-outline");
    expect(resolveSafeIconName("")).toBe("cube-outline");
  });

  it("labels item sizes in MB, KB, and unknown units", () => {
    expect(resolveSizeLabel(t, 2_500_000)).toContain("addonsStore.size_mb_value");
    expect(resolveSizeLabel(t, 5000)).toContain("addonsStore.size_kb_value");
    expect(resolveSizeLabel(t, undefined)).toBe("addonsStore.size_unknown");
    expect(resolveSizeLabel(t, 0)).toBe("addonsStore.size_unknown");
  });

  it("resolves connection labels for offline, online, and fallback messages", () => {
    expect(
      resolveConnectionLabel({
        t,
        requiresNetwork: false,
        networkAvailable: false,
      }),
    ).toBe("addonsStore.connection_offline_a11y");
    expect(
      resolveConnectionLabel({
        t,
        requiresNetwork: true,
        networkAvailable: true,
      }),
    ).toBe("addonsStore.connection_online_a11y");
    expect(
      resolveConnectionLabel({
        t,
        requiresNetwork: true,
        networkAvailable: false,
        networkMessage: "offline now",
      }),
    ).toBe("offline now");
    expect(
      resolveConnectionLabel({
        t,
        requiresNetwork: true,
        networkAvailable: false,
      }),
    ).toBe("addonsStore.connection_online_a11y");
  });

  it("builds detail rows with optional version and installed info", () => {
    const base = {
      t,
      categoryLabel: "Nutrition",
      itemTypeLabel: "Addon",
      accentColor: "#123",
      sizeLabel: "1 MB",
      connectionLabel: "Online",
      requiresNetwork: true,
      version: "1.0.0",
      installed: false,
      installedVersion: undefined,
    };
    const rows = buildStoreItemDetailRows(base);
    expect(rows).toHaveLength(5);
    expect(rows[0]).toEqual({
      label: "addonsStore.detail_category",
      value: "Nutrition",
    });
    expect(rows[1]).toEqual({
      label: "addonsStore.detail_type",
      value: "Addon",
      accent: "#123",
    });
    expect(rows[2]).toEqual({
      label: "addonsStore.detail_size",
      value: "1 MB",
    });
    expect(rows[3]).toEqual({
      label: "addonsStore.detail_connection",
      value: "Online",
      accent: "#FCD34D",
    });
    expect(rows[4]).toEqual({
      label: "addonsStore.detail_version",
      value: "1.0.0",
    });

    const offlineRows = buildStoreItemDetailRows({
      ...base,
      requiresNetwork: false,
      version: "unknown",
      installed: true,
      installedVersion: undefined,
    });
    expect(offlineRows).toHaveLength(5);
    expect(offlineRows[3].accent).toBe("#86EFAC");
    expect(offlineRows[4]).toEqual({
      label: "addonsStore.installed",
      value: "addonsStore.installed",
      accent: "#86EFAC",
    });

    const versionedRows = buildStoreItemDetailRows({
      ...base,
      version: undefined,
      installed: true,
      installedVersion: "2.0.0",
    });
    expect(versionedRows).toHaveLength(5);
    expect(versionedRows[4].value).toContain("2.0.0");
    expect(versionedRows[4].accent).toBe("#86EFAC");
  });
});
