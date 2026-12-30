import fs from "node:fs";
import path from "node:path";

const readSource = (relativePath: string): string =>
  fs.readFileSync(path.join(process.cwd(), relativePath), "utf8");

const collectSourceFiles = (directory: string): string[] => {
  const full = path.join(process.cwd(), directory);
  const results: string[] = [];
  for (const entry of fs.readdirSync(full, { withFileTypes: true })) {
    const relative = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "__tests__") continue;
      results.push(...collectSourceFiles(relative));
    } else if (/\.(ts|tsx)$/.test(entry.name) && !/\.test\.(ts|tsx)$/.test(entry.name)) {
      results.push(relative);
    }
  }
  return results;
};

describe("layout write architecture invariants", () => {
  it("keeps normal-mode layout utilities pure and free of storage or store mutations", () => {
    const pureFiles = [
      "src/utils/layoutGrid/normalModeRenderLayout.ts",
      "src/utils/layoutGrid/gridPlacementAndPush.ts",
      "src/utils/layoutGrid/gridGeometryAndSpans.ts",
    ];
    for (const file of pureFiles) {
      const source = readSource(file);
      expect(source).not.toMatch(/from\s+["']@\/src\/storage["']/);
      expect(source).not.toMatch(/useCustomizationStore/);
      expect(source).not.toMatch(/writeCustomizationStateToStorage/);
      expect(source).not.toMatch(/Storage\.(setItem|removeItem)/);
    }
    const normalGuard = readSource(pureFiles[0]);
    expect(normalGuard).toMatch(/import type \{ LayoutItem \}/);
  });

  it("routes persisted layout writes through the typed write gate", () => {
    const lockSource = readSource(
      "src/store/customization/layoutPersistenceLock.ts",
    );
    for (const reason of [
      "CUSTOMIZE_SAVE",
      "CLEAR_LOGS",
      "RESET_SCREEN",
      "FACTORY_RESET",
    ]) {
      expect(lockSource).toContain(`"${reason}"`);
    }
    expect(lockSource).toContain("isLayoutStorageWriteAllowed");
    expect(lockSource).toContain("withLayoutWriteGate");
    expect(lockSource).toContain("withLayoutPersistenceLock");

    const storeSource = readSource("src/store/customizationStore.ts");
    expect(storeSource).toContain("isLayoutStorageWriteAllowed()");
    expect(storeSource).toContain("withLayoutWriteGate(reason");
    expect(storeSource).not.toMatch(
      /Storage\.(setItem|removeItem)\(\s*["'`]CUSTOMIZATION_LAYOUTS/,
    );

    const directLiteralWrites = collectSourceFiles("src").filter((file) =>
      /Storage\.(setItem|removeItem)\(\s*["'`]CUSTOMIZATION_LAYOUTS/.test(
        readSource(file),
      ),
    );
    expect(directLiteralWrites).toEqual([]);
  });

  it("keeps normal-mode guard warnings dev-only and confined to the warning hook", () => {
    const warningSource = readSource(
      "src/components/GridLayout/useNormalModeGuardWarning.ts",
    );
    expect(warningSource).toContain("__DEV__");
    expect(warningSource).toContain("console.warn");
    expect(warningSource).toContain("screen=");
    const guardFiles = collectSourceFiles("src/components/GridLayout");
    const consoleUsers = guardFiles.filter((file) =>
      /console\.(warn|log|error)/.test(readSource(file)),
    );
    expect(consoleUsers).toEqual([
      "src/components/GridLayout/useNormalModeGuardWarning.ts",
    ]);
  });
});
