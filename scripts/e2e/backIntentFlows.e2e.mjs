// Web E2E: consume-on-use jump-intent back navigation (EN + AR) on PORT=4173.
// Runs against the exported SPA in dist/ served by scripts/web-preview.mjs.
// Uses playwright-core from an out-of-repo runner directory (no repo dependency).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const BASE_URL = process.env.E2E_BASE_URL ?? "http://127.0.0.1:4173";
const RUNNER_DIR =
  process.env.E2E_PLAYWRIGHT_DIR ?? path.join(os.homedir(), ".cache", "nufi-pw-runner");

const requireFromRunner = createRequire(path.join(RUNNER_DIR, "package.json"));
const { chromium } = requireFromRunner("playwright-core");

const findChromiumExecutable = () => {
  const cacheRoot = path.join(os.homedir(), ".cache", "ms-playwright");
  if (!fs.existsSync(cacheRoot)) return null;
  const candidates = [];
  for (const entry of fs.readdirSync(cacheRoot)) {
    const chrome = path.join(cacheRoot, entry, "chrome-linux", "chrome");
    const shell = path.join(cacheRoot, entry, "chrome-linux", "headless_shell");
    if (fs.existsSync(chrome)) candidates.push(chrome);
    if (fs.existsSync(shell)) candidates.push(shell);
  }
  return candidates.at(-1) ?? null;
};

const HOME_URL = "/(auth)/(tabs)/(home)";
const PROFILE_URL = "/(auth)/(tabs)/(profile)";
const SOURCE_URL = "/nutritionSystem";
const HOME_ROUTE = HOME_URL;
const PROFILE_ROUTE = PROFILE_URL;
const SOURCE_ROUTE = SOURCE_URL;

const gotoRoute = async (page, route) => {
  await page.goto(`${BASE_URL}${route}`, { waitUntil: "domcontentloaded" });
};

const waitForTestId = async (page, testId) => {
  debugUrl = page.url();
  await page.waitForSelector(`[data-testid="${testId}"]`, { timeout: 90000 });
  debugUrl = page.url();
};

const waitForNaturalParentScreen = async (page) => {
  // Content-level assertion: the Profile/Settings parent screen must render
  // and the Home widget must be absent, regardless of URL normalization.
  await page.waitForSelector('[data-testid="profile-row-personal"]', {
    timeout: 60000,
  });
  const homeCardCount = await page
    .locator('[data-testid="home-daily-targets-card"]')
    .count();
  if (homeCardCount > 0) {
    throw new Error("back landed on the Home screen instead of the parent");
  }
};

const pressTestId = async (page, testId) => {
  debugUrl = page.url();
  await page.click(`[data-testid="${testId}"]`, { timeout: 30000 });
  debugUrl = page.url();
};

let debugUrl = "";

const isOnHomeLikePath = () => {
  const pathname = decodeURIComponent(window.location.pathname);
  return pathname === "/" || pathname.split("/").includes("home");
};

const waitForRoute = async (page, route, timeout = 60000) => {
  if (route === HOME_ROUTE) {
    await page.waitForFunction(isOnHomeLikePath, undefined, { timeout });
    return;
  }
  const needle = route.replace("/", "");
  await page.waitForFunction(
    (segment) =>
      decodeURIComponent(window.location.pathname).includes(segment),
    needle,
    { timeout },
  );
};

const waitForRouteToChange = async (page, previous, timeout = 60000) => {
  const segment = previous.replace("/", "");
  await page.waitForFunction(
    (needle) => !decodeURIComponent(window.location.pathname).includes(needle),
    segment,
    { timeout },
  );
};

const seedSession = async (context, languageCode) => {
  await context.addInitScript((locale) => {
    window.localStorage.setItem("ONBOARDING_COMPLETED", "true");
    window.localStorage.setItem("IS_GUEST", "true");
    window.localStorage.setItem("LANGUAGE_CODE", locale);
  }, languageCode);
};

const runJumpFlow = async (browser, languageCode) => {
  const context = await browser.newContext();
  await seedSession(context, languageCode);
  const page = await context.newPage();
  page.setDefaultTimeout(90000);

  await gotoRoute(page, HOME_ROUTE);
  await waitForTestId(page, "home-daily-targets-card");
  await pressTestId(page, "home-daily-targets-card");

  await waitForRoute(page, SOURCE_ROUTE);
  const jumpedUrl = new URL(page.url());
  if (!jumpedUrl.searchParams.get("returnTo")) {
    throw new Error("jump flow: destination URL is missing the returnTo param");
  }

  await waitForTestId(page, "stack-header-back-button");
  await pressTestId(page, "stack-header-back-button");
  await waitForRoute(page, HOME_ROUTE);
  // Prove the Home screen itself rendered after the consumed jump intent.
  await waitForTestId(page, "home-daily-targets-card");

  await context.close();
};

const runManualFlow = async (browser, languageCode) => {
  const context = await browser.newContext();
  await seedSession(context, languageCode);
  const page = await context.newPage();
  page.setDefaultTimeout(90000);

  await gotoRoute(page, HOME_ROUTE);
  await waitForTestId(page, "home-daily-targets-card");

  // Manual entry to the source screen via tab/direct URL, then its own menu row.
  await gotoRoute(page, PROFILE_ROUTE);
  await waitForTestId(page, "profile-row-nutrition-system");
  await pressTestId(page, "profile-row-nutrition-system");

  await waitForRoute(page, SOURCE_ROUTE);

  await waitForTestId(page, "stack-header-back-button");
  await pressTestId(page, "stack-header-back-button");
  await waitForRouteToChange(page, SOURCE_ROUTE);
  await waitForNaturalParentScreen(page);
};

const runBrowserBackStaleIntentFlow = async (browser) => {
  const context = await browser.newContext();
  await seedSession(context, "en");
  const page = await context.newPage();
  page.setDefaultTimeout(90000);

  await gotoRoute(page, HOME_ROUTE);
  await waitForTestId(page, "home-daily-targets-card");
  await pressTestId(page, "home-daily-targets-card");
  await waitForRoute(page, SOURCE_ROUTE);

  // Browser-back exit must consume/invalidate the intent.
  await page.goBack();
  await waitForRoute(page, HOME_ROUTE);

  // Later manual revisit with the lingering returnTo param must not jump home.
  await gotoRoute(page, PROFILE_ROUTE);
  await waitForTestId(page, "profile-row-nutrition-system");
  const staleSourceUrl = `${BASE_URL}${SOURCE_URL}?returnTo=${encodeURIComponent(HOME_URL)}`;
  await page.goto(staleSourceUrl, { waitUntil: "domcontentloaded" });
  await waitForTestId(page, "stack-header-back-button");
  await pressTestId(page, "stack-header-back-button");
  await waitForRouteToChange(page, SOURCE_ROUTE);
  await waitForNaturalParentScreen(page);

  await context.close();
};

const scenarios = [
  { name: "jump-flow-en", run: (browser) => runJumpFlow(browser, "en") },
  { name: "manual-flow-en", run: (browser) => runManualFlow(browser, "en") },
  {
    name: "browser-back-stale-intent-en",
    run: (browser) => runBrowserBackStaleIntentFlow(browser),
  },
  { name: "jump-flow-ar", run: (browser) => runJumpFlow(browser, "ar") },
  { name: "manual-flow-ar", run: (browser) => runManualFlow(browser, "ar") },
];

const results = [];
const executablePath = findChromiumExecutable();
if (!executablePath) {
  console.error("backIntent E2E: no chromium executable found under ~/.cache/ms-playwright");
  process.exit(2);
}

const browser = await chromium.launch({ executablePath, headless: true });
let failed = 0;
for (const scenario of scenarios) {
  const startedAt = Date.now();
  try {
    await scenario.run(browser);
    results.push({ scenario: scenario.name, status: "passed", ms: Date.now() - startedAt });
    console.log(`PASS ${scenario.name}`);
  } catch (error) {
    failed += 1;
    results.push({
      scenario: scenario.name,
      status: "failed",
      error: String(error?.message ?? error),
      lastUrl: debugUrl,
      ms: Date.now() - startedAt,
    });
    console.error(`FAIL ${scenario.name}: ${error?.message ?? error} lastUrl=${debugUrl}`);
  }
}
await browser.close();

console.log(JSON.stringify({ baseUrl: BASE_URL, results }, null, 2));
process.exit(failed > 0 ? 1 : 0);
