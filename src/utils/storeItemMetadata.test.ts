import {
  formatStoreItemSize,
  getUtf8ByteLength,
  resolveLiveStoreImageUrl,
  resolveStoreItemSizeBytes,
  resolveStoreItemTypeKey,
} from "./storeItemMetadata";

describe("storeItemMetadata", () => {
  it("formats KB up to 1000 KB and switches to MB above 1000 KB", () => {
    expect(formatStoreItemSize(undefined)).toEqual({
      unit: "unknown",
      value: "",
    });
    expect(formatStoreItemSize(7018)).toEqual({
      unit: "kb",
      value: "7",
    });
    expect(formatStoreItemSize(1_000_000)).toEqual({
      unit: "kb",
      value: "1000",
    });
    expect(formatStoreItemSize(1_001_000)).toEqual({
      unit: "mb",
      value: "1",
    });
    expect(formatStoreItemSize(1_450_000)).toEqual({
      unit: "mb",
      value: "1.45",
    });
  });

  it("normalizes live store image URLs safely and rejects unsafe or missing URLs", () => {
    expect(
      resolveLiveStoreImageUrl({
        imageUrl: "addons/images/weather.png",
      }),
    ).toBe(
      "https://omarpatef2001-pixel.github.io/nufi-addons-store/addons/images/weather.png",
    );
    expect(
      resolveLiveStoreImageUrl({
        preview: { image: "https://cdn.example.com/keto.png" },
      }),
    ).toBe("https://cdn.example.com/keto.png");
    expect(
      resolveLiveStoreImageUrl({ imageUrl: "javascript:alert(1)" }),
    ).toBeUndefined();
    expect(resolveLiveStoreImageUrl({})).toBeUndefined();
  });

  it("resolves explicit size bytes or measures UTF-8 payload size", () => {
    expect(resolveStoreItemSizeBytes({ sizeBytes: 5120 })).toBe(5120);
    expect(resolveStoreItemSizeBytes({ sizeKb: 4.5 })).toBe(4500);
    expect(resolveStoreItemSizeBytes({}, "hello")).toBe(
      getUtf8ByteLength("hello"),
    );
  });

  it("resolves item type keys from existing renderKind, type, and category", () => {
    expect(
      resolveStoreItemTypeKey(
        { renderKind: "action_button", type: "button" },
        "widgets",
        "standalone_widget",
      ),
    ).toBe("addonsStore.item_type_button");
    expect(
      resolveStoreItemTypeKey(
        { renderKind: "static_widget", type: "builtin_component" },
        "widgets",
        "standalone_widget",
      ),
    ).toBe("addonsStore.item_type_widget");
    expect(
      resolveStoreItemTypeKey(
        { renderKind: "interactive_screen", type: "screen" },
        "widgets",
        "standalone_widget",
      ),
    ).toBe("addonsStore.item_type_screen");
    expect(
      resolveStoreItemTypeKey(
        { type: "data_pack" },
        "data_packs",
        "embedded_data",
      ),
    ).toBe("addonsStore.item_type_data_pack");
    expect(resolveStoreItemTypeKey({ type: "app_mode" }, "modes")).toBe(
      "addonsStore.item_type_mode",
    );
    expect(resolveStoreItemTypeKey({ type: "theme" }, "themes")).toBe(
      "addonsStore.item_type_theme",
    );
    expect(resolveStoreItemTypeKey({ type: "shape_pack" }, "themes")).toBe(
      "addonsStore.item_type_shape",
    );
  });
});
