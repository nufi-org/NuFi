import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { pathToFileURL } from "node:url";

const BASE_URL = (
  process.env.LAYOUT_BROWSER_BASE_URL ?? "http://127.0.0.1:3000"
).replace(/\/$/, "");
const LAYOUT_STORAGE_KEY = "CUSTOMIZATION_LAYOUTS";
const DEFAULT_VIEWPORT = { width: 390, height: 844 };
const HIDDEN_INSTANCE_ID = "navigation.meal_history:default";

const SCREENS = [
  { id: "home", route: "/(auth)/(tabs)/(home)" },
  { id: "foods", route: "/(auth)/(tabs)/(foods)" },
  { id: "achievements", route: "/(auth)/(tabs)/(achievements)" },
  { id: "transformation", route: "/(auth)/(tabs)/(transformation)" },
  { id: "profile", route: "/(auth)/(tabs)/(profile)" },
];

const requireModule = createRequire(import.meta.url);

const unwrapLoadedModule = (loaded) => {
  if (!loaded?.chromium) {
    if (loaded?.default?.chromium) return loaded.default;
    return null;
  }
  return loaded;
};

const tryRequireCandidate = (target) => {
  try {
    return requireModule(target);
  } catch {
    return null;
  }
};

const tryImportCandidate = async (specifier) => {
  try {
    return await import(specifier);
  } catch {
    return null;
  }
};

const loadFromCandidate = async (candidate) => {
  const isPath = candidate.startsWith("/") || candidate.startsWith(".");
  const target = isPath ? path.resolve(candidate) : candidate;
  const required = unwrapLoadedModule(tryRequireCandidate(target));
  if (required) return required;
  const specifier = isPath ? pathToFileURL(target).href : candidate;
  return unwrapLoadedModule(await tryImportCandidate(specifier));
};

const loadPlaywright = async () => {
  const candidates = [
    process.env.PLAYWRIGHT_CORE_PATH,
    "playwright-core",
    "playwright",
  ].filter(Boolean);
  for (const candidate of candidates) {
    const loaded = await loadFromCandidate(candidate);
    if (loaded) return loaded;
  }
  throw new Error(
    "Playwright is not available. Install playwright-core or set PLAYWRIGHT_CORE_PATH.",
  );
};

let browser;

before(async () => {
  let response;
  try {
    response = await fetch(BASE_URL);
  } catch (error) {
    throw new Error(
      `Web preview is not reachable at ${BASE_URL}. Start it with "npm start" first.`,
      { cause: error },
    );
  }
  assert.ok(response.ok, `Web preview returned HTTP ${response.status}`);
  const playwright = await loadPlaywright();
  browser = await playwright.chromium.launch({
    headless: true,
    ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE }
      : {}),
  });
});

after(async () => {
  await browser?.close();
});

const createSeededPage = async ({
  language = "en",
  layoutRaw = null,
  viewport = DEFAULT_VIEWPORT,
} = {}) => {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto(`${BASE_URL}/`);
  await page.evaluate(
    ({ languageCode, rawLayout }) => {
      localStorage.clear();
      localStorage.setItem("ONBOARDING_COMPLETED", "true");
      localStorage.setItem("IS_GUEST", "true");
      localStorage.setItem("LANGUAGE_CODE", languageCode);
      if (rawLayout !== null) {
        localStorage.setItem("CUSTOMIZATION_LAYOUTS", rawLayout);
      }
    },
    { languageCode: language, rawLayout: layoutRaw },
  );
  return { context, page, pageErrors };
};

const collectLayoutSnapshot = (page) =>
  page.evaluate(() => {
    const items = Array.from(
      document.querySelectorAll('[data-testid^="grid-item-normal-"]'),
    ).map((element) => {
      const rect = element.getBoundingClientRect();
      const left = rect.left + window.scrollX;
      const top = rect.top + window.scrollY;
      return {
        id: element
          .getAttribute("data-testid")
          .replace("grid-item-normal-", ""),
        left: Math.round(left * 100) / 100,
        right: Math.round((left + rect.width) * 100) / 100,
        top: Math.round(top * 100) / 100,
        bottom: Math.round((top + rect.height) * 100) / 100,
        width: Math.round(rect.width * 100) / 100,
        height: Math.round(rect.height * 100) / 100,
      };
    });
    const overlaps = [];
    const epsilon = 0.5;
    const overlapsOnAxis = (startA, endA, startB, endB) =>
      startA < endB - epsilon && endA > startB + epsilon;
    for (let first = 0; first < items.length; first += 1) {
      for (let second = first + 1; second < items.length; second += 1) {
        const a = items[first];
        const b = items[second];
        const overlapsX = overlapsOnAxis(a.left, a.right, b.left, b.right);
        const overlapsY = overlapsOnAxis(a.top, a.bottom, b.top, b.bottom);
        if (overlapsX && overlapsY) {
          overlaps.push([a.id, b.id]);
        }
      }
    }
    return {
      items,
      overlaps,
      direction: document.documentElement.dir,
      language: document.documentElement.lang,
      viewportWidth: window.innerWidth,
      horizontalOverflow:
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth + 1,
    };
  });

const waitForStableLayout = async (page) => {
  await page.waitForSelector('[data-testid^="grid-item-normal-"]', {
    state: "attached",
    timeout: 20000,
  });
  await page
    .evaluate(() =>
      document.fonts ? document.fonts.ready.then(() => true) : true,
    )
    .catch(() => true);
  await page.waitForTimeout(400);
  let previousSignature = "";
  let stableSamples = 0;
  let snapshot = null;
  for (let attempt = 0; attempt < 40; attempt += 1) {
    snapshot = await collectLayoutSnapshot(page);
    const signature = JSON.stringify(snapshot.items);
    if (signature === previousSignature) {
      stableSamples += 1;
    } else {
      previousSignature = signature;
      stableSamples = 0;
    }
    if (stableSamples >= 2) return snapshot;
    await page.waitForTimeout(200);
  }
  throw new Error("Normal-mode layout did not stabilize.");
};

const layoutGeometry = (snapshot) =>
  Object.fromEntries(
    snapshot.items.map((item) => [
      item.id,
      {
        left: item.left,
        top: item.top,
        width: item.width,
        height: item.height,
      },
    ]),
  );

const assertNoOverlaps = (snapshot, label) => {
  assert.ok(snapshot.items.length > 0, `${label}: expected visible items`);
  assert.deepEqual(
    snapshot.overlaps,
    [],
    `${label}: overlapping items ${JSON.stringify(snapshot.overlaps)}`,
  );
  assert.equal(
    snapshot.horizontalOverflow,
    false,
    `${label}: document has horizontal overflow`,
  );
  for (const item of snapshot.items) {
    assert.ok(
      item.width > 0 && item.height >= 0,
      `${label}: item ${item.id} has invalid size`,
    );
    assert.ok(
      item.left >= -0.5,
      `${label}: item ${item.id} extends past the left edge`,
    );
    assert.ok(
      item.right <= snapshot.viewportWidth + 0.5,
      `${label}: item ${item.id} extends past the right edge`,
    );
  }
};

const readLayoutStorage = (page) =>
  page.evaluate((key) => localStorage.getItem(key), LAYOUT_STORAGE_KEY);

const assertLayoutStorage = async (page, expected, label) => {
  assert.equal(
    await readLayoutStorage(page),
    expected,
    `${label}: layout storage changed unexpectedly`,
  );
};

const createSavedOverriddenLayout = async () => {
  const { context, page, pageErrors } = await createSeededPage();
  try {
    await page.goto(`${BASE_URL}/customization`);
    await page.getByRole("button", { name: /Home/i }).first().click();
    await page.waitForSelector('[data-testid="customization-edit-toolbar"]', {
      timeout: 20000,
    });
    const selectItem = page.locator(
      `[data-testid="customization-select-item-${HIDDEN_INSTANCE_ID}"]`,
    );
    await selectItem.waitFor({ timeout: 15000 });
    await selectItem.click();
    await page.locator('[data-testid="customization-hide-selected"]').click();
    await page.waitForTimeout(250);
    const draftStorage = await readLayoutStorage(page);
    await page.locator('[data-testid="customization-toolbar-save"]').click();
    await page.waitForFunction(
      (key) => Boolean(localStorage.getItem(key)),
      LAYOUT_STORAGE_KEY,
      { timeout: 15000 },
    );
    const rawLayout = await readLayoutStorage(page);
    return { rawLayout, draftStorage, pageErrors };
  } finally {
    await context.close();
  }
};

const buildCollidingFixture = (rawLayout) => {
  const parsed = JSON.parse(rawLayout);
  const homeItems = parsed.state.layouts.home;
  for (let index = 0; index < 3; index += 1) {
    homeItems[index] = {
      ...homeItems[index],
      visible: true,
      row: 0,
      col: index,
      colSpan: 8,
      rowSpan: 4,
      order: index,
    };
  }
  if (homeItems[4]) {
    homeItems[4] = {
      ...homeItems[4],
      visible: true,
      row: -2,
      col: -3,
      colSpan: 99,
      rowSpan: 0,
      order: 4,
    };
  }
  const rotatingTipsIndex = homeItems.findIndex(
    (item) => item.widgetId === "daily_tips.cards",
  );
  if (rotatingTipsIndex >= 0) {
    homeItems[rotatingTipsIndex] = {
      ...homeItems[rotatingTipsIndex],
      visible: false,
    };
  }
  return JSON.stringify(parsed);
};

void describe("layout normal-mode browser guard", () => {
  void it(
    "renders all five screens without DOM overlap in EN and AR without layout writes",
    { timeout: 180000 },
    async () => {
      for (const language of ["en", "ar"]) {
        const { context, page, pageErrors } = await createSeededPage({
          language,
        });
        try {
          for (const screen of SCREENS) {
            await page.goto(`${BASE_URL}/${screen.route}`);
            const snapshot = await waitForStableLayout(page);
            assert.equal(
              snapshot.direction,
              language === "ar" ? "rtl" : "ltr",
              `${language}:${screen.id}: unexpected direction`,
            );
            assert.equal(
              snapshot.language,
              language === "ar" ? "ar" : "en",
              `${language}:${screen.id}: unexpected html language`,
            );
            assertNoOverlaps(snapshot, `${language}:${screen.id}`);
            await assertLayoutStorage(
              page,
              null,
              `${language}:${screen.id} normal render`,
            );
          }
          assert.deepEqual(pageErrors, []);
        } finally {
          await context.close();
        }
      }
    },
  );

  void it(
    "writes saved layout only on explicit save and keeps draft edits out of storage",
    { timeout: 120000 },
    async () => {
      const { rawLayout, draftStorage, pageErrors } =
        await createSavedOverriddenLayout();
      assert.deepEqual(pageErrors, []);
      assert.equal(
        draftStorage,
        null,
        "draft-only hide must not write saved layout",
      );
      assert.ok(rawLayout, "explicit save must persist layout data");
      const savedHome = JSON.parse(rawLayout).state.layouts.home;
      const hiddenItem = savedHome.find(
        (item) => item.instanceId === HIDDEN_INSTANCE_ID,
      );
      assert.equal(hiddenItem?.visible, false);

      const seeded = await createSeededPage({ layoutRaw: rawLayout });
      try {
        await seeded.page.goto(`${BASE_URL}/(auth)/(tabs)/(home)`);
        const snapshot = await waitForStableLayout(seeded.page);
        assertNoOverlaps(snapshot, "explicit-save home");
        assert.equal(
          snapshot.items.some((item) => item.id === HIDDEN_INSTANCE_ID),
          false,
          "hidden item should not render in normal mode",
        );
        assert.equal(snapshot.items.length, 9);
        await assertLayoutStorage(
          seeded.page,
          rawLayout,
          "normal render after explicit save",
        );

        await seeded.page.goto(`${BASE_URL}/customization`);
        await seeded.page.getByRole("button", { name: /Home/i }).first().click();
        await seeded.page.waitForSelector(
          '[data-testid="customization-edit-toolbar"]',
          { timeout: 20000 },
        );
        const selectItem = seeded.page
          .locator('[data-testid^="customization-select-item-"]')
          .first();
        await selectItem.click();
        await seeded.page
          .locator('[data-testid="customization-hide-selected"]')
          .click();
        await seeded.page.waitForTimeout(250);
        await assertLayoutStorage(
          seeded.page,
          rawLayout,
          "draft hide with existing saved layout",
        );
        await seeded.page
          .locator('[data-testid="customization-toolbar-cancel"]')
          .click();
        await seeded.page.waitForTimeout(350);
        await assertLayoutStorage(
          seeded.page,
          rawLayout,
          "draft cancel with existing saved layout",
        );
        assert.deepEqual(seeded.pageErrors, []);
      } finally {
        await seeded.context.close();
      }
    },
  );

  void it(
    "keeps colliding snapshots immutable and resolves them deterministically across reloads, mounts, resizes, and language switches",
    { timeout: 180000 },
    async () => {
      const { rawLayout, pageErrors } = await createSavedOverriddenLayout();
      assert.deepEqual(pageErrors, []);
      const collidingLayout = buildCollidingFixture(rawLayout);

      const seeded = await createSeededPage({
        language: "en",
        layoutRaw: collidingLayout,
      });
      const { page } = seeded;
      try {
        await page.goto(`${BASE_URL}/(auth)/(tabs)/(home)`);
        const initialEn = await waitForStableLayout(page);
        assertNoOverlaps(initialEn, "colliding fixture EN initial");
        assert.equal(initialEn.direction, "ltr");
        await assertLayoutStorage(
          page,
          collidingLayout,
          "colliding fixture initial load",
        );
        const enGeometry = layoutGeometry(initialEn);

        for (let reloadIndex = 0; reloadIndex < 2; reloadIndex += 1) {
          await page.reload();
          const reloaded = await waitForStableLayout(page);
          assertNoOverlaps(reloaded, `colliding fixture reload ${reloadIndex}`);
          assert.deepEqual(
            layoutGeometry(reloaded),
            enGeometry,
            `reload ${reloadIndex} must keep deterministic coordinates`,
          );
          await assertLayoutStorage(
            page,
            collidingLayout,
            `colliding fixture reload ${reloadIndex}`,
          );
        }

        for (const screen of SCREENS.filter((entry) => entry.id !== "home")) {
          await page.goto(`${BASE_URL}/${screen.route}`);
          const snapshot = await waitForStableLayout(page);
          assertNoOverlaps(snapshot, `mount ${screen.id}`);
          await assertLayoutStorage(
            page,
            collidingLayout,
            `screen mount ${screen.id}`,
          );
        }
        await page.goto(`${BASE_URL}/(auth)/(tabs)/(home)`);
        const afterMounts = await waitForStableLayout(page);
        assert.deepEqual(
          layoutGeometry(afterMounts),
          enGeometry,
          "screen mounts must not alter home coordinates",
        );
        await assertLayoutStorage(
          page,
          collidingLayout,
          "screen mounts before return",
        );

        for (const viewport of [
          { width: 360, height: 800 },
          { width: 768, height: 1024 },
          { width: 1280, height: 800 },
        ]) {
          await page.setViewportSize(viewport);
          const resized = await waitForStableLayout(page);
          assertNoOverlaps(
            resized,
            `resize ${viewport.width}x${viewport.height}`,
          );
          await assertLayoutStorage(
            page,
            collidingLayout,
            `resize ${viewport.width}x${viewport.height}`,
          );
        }
        await page.setViewportSize(DEFAULT_VIEWPORT);
        const afterResize = await waitForStableLayout(page);
        assert.deepEqual(
          layoutGeometry(afterResize),
          enGeometry,
          "returning to default viewport must restore deterministic coordinates",
        );

        await page.goto(`${BASE_URL}/language`);
        await page.getByText("العربية", { exact: true }).click();
        await page.waitForFunction(
          () =>
            document.documentElement.dir === "rtl" &&
            document.documentElement.lang === "ar",
        );
        await assertLayoutStorage(
          page,
          collidingLayout,
          "language switch to Arabic",
        );
        await page.goto(`${BASE_URL}/(auth)/(tabs)/(home)`);
        const initialAr = await waitForStableLayout(page);
        assert.equal(initialAr.direction, "rtl");
        assert.equal(initialAr.language, "ar");
        assertNoOverlaps(initialAr, "colliding fixture AR initial");
        await assertLayoutStorage(
          page,
          collidingLayout,
          "AR normal render",
        );
        const arGeometry = layoutGeometry(initialAr);
        await page.reload();
        const arReload = await waitForStableLayout(page);
        assertNoOverlaps(arReload, "colliding fixture AR reload");
        assert.deepEqual(
          layoutGeometry(arReload),
          arGeometry,
          "AR reload must keep deterministic coordinates",
        );
        await assertLayoutStorage(
          page,
          collidingLayout,
          "AR reload render",
        );

        await page.goto(`${BASE_URL}/language`);
        await page.getByText("English", { exact: true }).click();
        await page.waitForFunction(
          () =>
            document.documentElement.dir === "ltr" &&
            document.documentElement.lang === "en",
        );
        await assertLayoutStorage(
          page,
          collidingLayout,
          "language switch back to English",
        );
        await page.goto(`${BASE_URL}/(auth)/(tabs)/(home)`);
        const backToEn = await waitForStableLayout(page);
        assertNoOverlaps(backToEn, "back to EN home");
        assert.deepEqual(
          layoutGeometry(backToEn),
          enGeometry,
          "returning to English must restore deterministic coordinates",
        );
        await assertLayoutStorage(
          page,
          collidingLayout,
          "back to EN normal render",
        );

        await page.goto(`${BASE_URL}/customization`);
        await page.getByRole("button", { name: /Home/i }).first().click();
        await page.waitForSelector(
          '[data-testid="customization-edit-toolbar"]',
          { timeout: 20000 },
        );
        const selectItem = page
          .locator('[data-testid^="customization-select-item-"]')
          .first();
        await selectItem.click();
        await page.locator('[data-testid="customization-hide-selected"]').click();
        await page.waitForTimeout(250);
        await assertLayoutStorage(
          page,
          collidingLayout,
          "draft action with injected layout",
        );
        await page
          .locator('[data-testid="customization-toolbar-cancel"]')
          .click();
        await page.waitForTimeout(350);
        await assertLayoutStorage(
          page,
          collidingLayout,
          "draft cancel with injected layout",
        );
        await page.goto(`${BASE_URL}/(auth)/(tabs)/(home)`);
        const afterDraft = await waitForStableLayout(page);
        assert.deepEqual(
          layoutGeometry(afterDraft),
          enGeometry,
          "draft state change must not alter normal render coordinates",
        );
        assert.deepEqual(seeded.pageErrors, []);
      } finally {
        await seeded.context.close();
      }
    },
  );

  void it(
    "supports explicit screen reset and log deletion without and with layout reset",
    { timeout: 150000 },
    async () => {
      const { rawLayout, pageErrors } = await createSavedOverriddenLayout();
      assert.deepEqual(pageErrors, []);
      const seeded = await createSeededPage({ layoutRaw: rawLayout });
      const { page } = seeded;
      try {
        await page.goto(`${BASE_URL}/dataAndLayout`);
        await page.waitForSelector('[data-testid="data-layout-layouts-section"]', {
          timeout: 20000,
        });
        await page.locator('[data-testid="data-layout-toggle-screens"]').click();
        await page.waitForSelector(
          '[data-testid="data-layout-restore-screen-home"]',
          { timeout: 15000 },
        );
        assert.equal(
          await page
            .locator('[data-testid="data-layout-screen-status-home"]')
            .innerText(),
          "Custom layout",
        );

        await page.locator('[data-testid="data-layout-open-delete-all"]').click();
        await page.locator('[data-testid="data-layout-all-entries-ack"]').click();
        await page
          .locator('[data-testid="data-layout-all-entries-continue"]')
          .click();
        await page
          .locator('[data-testid="data-layout-all-entries-confirm"]')
          .click();
        await page.waitForTimeout(1000);
        await assertLayoutStorage(
          page,
          rawLayout,
          "delete logs without layout reset",
        );

        await page.locator('[data-testid="data-layout-open-delete-all"]').click();
        await page.locator('[data-testid="data-layout-all-entries-ack"]').click();
        await page
          .locator('[data-testid="data-layout-all-entries-reset-toggle"]')
          .click();
        await page
          .locator('[data-testid="data-layout-all-entries-continue"]')
          .click();
        await page
          .locator('[data-testid="data-layout-all-entries-confirm"]')
          .click();
        await page.waitForFunction(
          (previous) =>
            localStorage.getItem("CUSTOMIZATION_LAYOUTS") !== previous,
          rawLayout,
          { timeout: 15000 },
        );
        const afterClear = await readLayoutStorage(page);
        assert.ok(afterClear && afterClear !== rawLayout);
        const clearedHome = JSON.parse(afterClear).state.layouts.home;
        assert.equal(
          clearedHome.find((item) => item.instanceId === HIDDEN_INSTANCE_ID)
            ?.visible,
          true,
        );
        await page.waitForFunction(
          () =>
            document.querySelector(
              '[data-testid="data-layout-screen-status-home"]',
            )?.textContent === "Default layout",
          null,
          { timeout: 15000 },
        );

        await page.evaluate(
          ({ key, value }) => localStorage.setItem(key, value),
          { key: LAYOUT_STORAGE_KEY, value: rawLayout },
        );
        await page.reload();
        await page.waitForSelector('[data-testid="data-layout-layouts-section"]', {
          timeout: 20000,
        });
        await page.locator('[data-testid="data-layout-toggle-screens"]').click();
        await page.waitForSelector(
          '[data-testid="data-layout-restore-screen-home"]',
          { timeout: 15000 },
        );
        assert.equal(
          await page
            .locator('[data-testid="data-layout-screen-status-home"]')
            .innerText(),
          "Custom layout",
        );
        await page
          .locator('[data-testid="data-layout-restore-screen-home"]')
          .click();
        await page
          .locator('[data-testid="data-layout-screen-layout-confirm"]')
          .click();
        await page.waitForFunction(
          (previous) => {
            const current = localStorage.getItem("CUSTOMIZATION_LAYOUTS");
            return current !== null && current !== previous;
          },
          rawLayout,
          { timeout: 15000 },
        );
        const afterReset = await readLayoutStorage(page);
        const resetHome = JSON.parse(afterReset).state.layouts.home;
        assert.equal(
          resetHome.find((item) => item.instanceId === HIDDEN_INSTANCE_ID)
            ?.visible,
          true,
        );
        await page.waitForFunction(
          () =>
            document.querySelector(
              '[data-testid="data-layout-screen-status-home"]',
            )?.textContent === "Default layout",
          null,
          { timeout: 15000 },
        );
        assert.deepEqual(seeded.pageErrors, []);
      } finally {
        await seeded.context.close();
      }
    },
  );

  void it(
    "removes saved layout storage during local factory reset",
    { timeout: 120000 },
    async () => {
      const { rawLayout, pageErrors } = await createSavedOverriddenLayout();
      assert.deepEqual(pageErrors, []);
      const seeded = await createSeededPage({ layoutRaw: rawLayout });
      const { page } = seeded;
      try {
        await page.goto(`${BASE_URL}/dataAndLayout`);
        await page.waitForSelector(
          '[data-testid="data-layout-open-factory-reset"]',
          { timeout: 20000 },
        );
        await page
          .locator('[data-testid="data-layout-open-factory-reset"]')
          .click();
        await page.waitForSelector('[data-testid="data-layout-factory-dialog"]', {
          timeout: 15000,
        });
        await page.locator('[data-testid="data-layout-factory-input"]').fill("RESET");
        assert.equal(
          await page
            .locator('[data-testid="data-layout-factory-confirm"]')
            .isDisabled(),
          false,
        );
        await page
          .locator('[data-testid="data-layout-factory-confirm"]')
          .click();
        await page.waitForFunction(
          () => !localStorage.getItem("CUSTOMIZATION_LAYOUTS"),
          null,
          { timeout: 15000 },
        );
        await page.waitForFunction(
          () => window.location.pathname === "/onboarding",
          null,
          { timeout: 15000 },
        );
        assert.equal(await readLayoutStorage(page), null);
        assert.deepEqual(seeded.pageErrors, []);
      } finally {
        await seeded.context.close();
      }
    },
  );
});
