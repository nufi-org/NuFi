import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  formatStoreItemSize,
  getUtf8ByteLength,
  resolveLiveStoreImageUrl,
  resolveStoreItemSizeBytes,
  resolveStoreItemTypeKey,
} from "../src/utils/storeItemMetadata.ts";

void describe("storeItemMetadata", () => {
  void it("formats item sizes in KB up to 1000 KB and switches to MB above 1000 KB", () => {
    assert.deepEqual(formatStoreItemSize(undefined), {
      unit: "unknown",
      value: "",
    });
    assert.deepEqual(formatStoreItemSize(0), {
      unit: "unknown",
      value: "",
    });
    assert.deepEqual(formatStoreItemSize(2306), {
      unit: "kb",
      value: "2.3",
    });
    assert.deepEqual(formatStoreItemSize(7018), {
      unit: "kb",
      value: "7",
    });
    assert.deepEqual(formatStoreItemSize(1_000_000), {
      unit: "kb",
      value: "1000",
    });
    assert.deepEqual(formatStoreItemSize(1_001_000), {
      unit: "mb",
      value: "1",
    });
    assert.deepEqual(formatStoreItemSize(1_450_000), {
      unit: "mb",
      value: "1.45",
    });
  });

  void it("resolves live store image URLs safely without bundled fallbacks", () => {
    assert.equal(
      resolveLiveStoreImageUrl({
        imageUrl: "addons/images/keto.png",
      }),
      "https://omarpatef2001-pixel.github.io/nufi-addons-store/addons/images/keto.png",
    );
    assert.equal(
      resolveLiveStoreImageUrl({
        preview: { thumbnail: "https://cdn.example.com/weather.webp" },
      }),
      "https://cdn.example.com/weather.webp",
    );
    assert.equal(
      resolveLiveStoreImageUrl({
        imageUrl: "data:image/png;base64,abc",
      }),
      undefined,
    );
    assert.equal(
      resolveLiveStoreImageUrl({
        imageUrl: "../../secret.png",
      }),
      undefined,
    );
    assert.equal(resolveLiveStoreImageUrl({}), undefined);
  });

  void it("measures payload UTF-8 bytes and respects explicit size fields", () => {
    assert.equal(getUtf8ByteLength("abc"), 3);
    assert.equal(resolveStoreItemSizeBytes({ sizeBytes: 4200 }), 4200);
    assert.equal(resolveStoreItemSizeBytes({ sizeKb: 12.5 }), 12500);
    assert.equal(
      resolveStoreItemSizeBytes({}, { id: "weather.current" }),
      getUtf8ByteLength(JSON.stringify({ id: "weather.current" })),
    );
  });

  void it("resolves granular item types by reusing existing addon metadata and categories", () => {
    assert.equal(
      resolveStoreItemTypeKey(
        { renderKind: "action_button", type: "button" },
        "widgets",
        "standalone_widget",
      ),
      "addonsStore.item_type_button",
    );
    assert.equal(
      resolveStoreItemTypeKey(
        { renderKind: "interactive_screen", type: "screen" },
        "widgets",
        "standalone_widget",
      ),
      "addonsStore.item_type_screen",
    );
    assert.equal(
      resolveStoreItemTypeKey(
        { renderKind: "dynamic_widget", type: "dynamic_card" },
        "widgets",
        "standalone_widget",
      ),
      "addonsStore.item_type_widget",
    );
    assert.equal(
      resolveStoreItemTypeKey(
        { type: "data_pack" },
        "data_packs",
        "embedded_data",
      ),
      "addonsStore.item_type_data_pack",
    );
    assert.equal(
      resolveStoreItemTypeKey({ type: "app_mode" }, "modes"),
      "addonsStore.item_type_mode",
    );
    assert.equal(
      resolveStoreItemTypeKey({ type: "color_theme" }, "themes"),
      "addonsStore.item_type_theme",
    );
    assert.equal(
      resolveStoreItemTypeKey({ type: "shape_pack" }, "themes"),
      "addonsStore.item_type_shape",
    );
  });
});
