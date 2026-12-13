import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import StoreStatusBar from "./index";

let mockDir: "rtl" | "ltr" = "rtl";

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, params?: Record<string, unknown>) =>
      params && "count" in params ? `${key}:${String(params.count)}` : key,
    i18n: {
      dir: () => mockDir,
    },
  }),
}));

jest.mock("@expo/vector-icons", () => {
  const mockReact = jest.requireActual<typeof import("react")>("react");
  return {
    Ionicons: (props: Record<string, unknown>) =>
      mockReact.createElement("Ionicons", props),
  };
});

const renderBar = (element: React.ReactElement) => {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(element);
  });
  return tree;
};

describe("StoreStatusBar", () => {
  it("renders signal bars, status label, pending requests, and downloading count in RTL", () => {
    mockDir = "rtl";
    const tree = renderBar(
      <StoreStatusBar
        connectionStatus="connected"
        signal={{ quality: "optimal", bars: 3, color: "#3B82F6" }}
        pendingRequestsCount={2}
        activeDownloadsCount={1}
      />,
    );

    const bar = tree.root.findByProps({ testID: "store-status-bar" });
    expect(bar.props.style).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ flexDirection: "row", direction: "rtl" }),
      ]),
    );

    const wifi = tree.root.findByProps({ testID: "store-wifi-indicator" });
    expect(wifi.props.accessibilityValue).toEqual({ min: 0, max: 3, now: 3 });

    const statusLabel = tree.root.findByProps({
      testID: "store-connection-label",
    });
    expect(statusLabel.props.children).toBe("addonsStore.status_connected");

    const pending = tree.root.findByProps({ testID: "store-pending-uploads" });
    expect(pending.props.accessibilityLabel).toBe(
      "addonsStore.pending_requests_label:2",
    );
    expect(pending.findByProps({ name: "arrow-up" }).props.color).toBe(
      "#FBBF24",
    );

    const downloading = tree.root.findByProps({
      testID: "store-active-downloads",
    });
    expect(downloading.props.accessibilityLabel).toBe(
      "addonsStore.downloading_items_label:1",
    );
    expect(downloading.findByProps({ name: "arrow-down" }).props.color).toBe(
      "#38BDF8",
    );
  });

  it("renders error state, weak signal bar count, and LTR direction", () => {
    mockDir = "ltr";
    const tree = renderBar(
      <StoreStatusBar
        connectionStatus="error"
        signal={{ quality: "weak", bars: 1, color: "#EF4444" }}
        pendingRequestsCount={0}
        activeDownloadsCount={0}
      />,
    );

    const bar = tree.root.findByProps({ testID: "store-status-bar" });
    expect(bar.props.style).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ flexDirection: "row", direction: "ltr" }),
      ]),
    );

    const wifi = tree.root.findByProps({ testID: "store-wifi-indicator" });
    expect(wifi.props.accessibilityValue).toEqual({ min: 0, max: 3, now: 1 });

    const statusLabel = tree.root.findByProps({
      testID: "store-connection-label",
    });
    expect(statusLabel.props.children).toBe("addonsStore.status_error");
  });
});
