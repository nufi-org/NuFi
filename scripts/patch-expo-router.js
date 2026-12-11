const fs = require("node:fs");
const path = require("node:path");

const root = process.cwd();
const packageJsonPath = path.resolve(
  root,
  "node_modules/expo-router/package.json",
);

if (!fs.existsSync(packageJsonPath)) {
  process.exit(0);
}

const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, "utf8"));
const routerStoreExport = {
  types: {
    default: "./build/global-state/useStore.d.ts",
  },
  default: "./build/global-state/useStore.js",
};

if (
  packageJson.exports?.["./build/global-state/router-store"]?.default ===
  routerStoreExport.default
) {
  process.exit(0);
}

const exportsWithRouterStore = {};

for (const [key, value] of Object.entries(packageJson.exports || {})) {
  exportsWithRouterStore[key] = value;
  if (key === "./build/*") {
    exportsWithRouterStore["./build/global-state/router-store"] =
      routerStoreExport;
  }
}

packageJson.exports = exportsWithRouterStore;
fs.writeFileSync(packageJsonPath, `${JSON.stringify(packageJson, null, 2)}\n`);
