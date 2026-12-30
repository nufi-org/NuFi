import path from "node:path";
import { pathToFileURL } from "node:url";

const mockRegisterHooks = jest.fn();

jest.mock("node:module", () => ({
  registerHooks: (...args) => mockRegisterHooks(...args),
}));

const loader = require("../node-test-loader.mjs");

const findHookConfig = () => mockRegisterHooks.mock.calls[0][0];

describe("node-test-loader deterministic resolution helpers", () => {
  it("resolves existing files, directories, and missing paths", () => {
    const storageIndex = path.resolve("src/storage/index.ts");
    expect(loader.resolveExistingFile(path.resolve("src/storage"))).toBe(
      storageIndex,
    );
    expect(loader.resolveExistingFile(path.resolve("package.json"))).toBe(
      path.resolve("package.json"),
    );
    expect(loader.resolveExistingFile(path.resolve("does-not-exist"))).toBeNull();
    expect(loader.resolveExistingFile(path.resolve("src"))).toBeNull();
  });

  it("resolves @/ aliases and ignores non-alias specifiers", () => {
    const storageIndex = path.resolve("src/storage/index.ts");
    expect(loader.resolveAliasPath("@/src/storage")).toBe(storageIndex);
    expect(loader.resolveAliasPath("./src/storage")).toBeNull();
    expect(loader.resolveAliasPath("@/missing")).toBeNull();
  });

  it("resolves relative file URLs and rejects unsupported parents", () => {
    const parentURL = pathToFileURL(
      path.resolve("scripts/shared/ingestPipelineCore.mjs"),
    ).href;
    expect(loader.resolveRelativePath("../fnddsIngest/fnddsParsers.mjs", parentURL)).toBe(
      path.resolve("scripts/fnddsIngest/fnddsParsers.mjs"),
    );
    expect(loader.resolveRelativePath("node:fs", parentURL)).toBeNull();
    expect(loader.resolveRelativePath("./anything")).toBeNull();
    expect(loader.resolveRelativePath("./anything", "node:internal")).toBeNull();
  });

  it("registers hooks that resolve aliases, relatives, and pass through others", () => {
    expect(mockRegisterHooks).toHaveBeenCalledTimes(1);
    const hook = findHookConfig();
    const parentURL = pathToFileURL(
      path.resolve("scripts/node-test-loader.mjs"),
    ).href;
    const nextResolve = jest.fn((specifier) => ({ url: specifier }));

    expect(hook.resolve("@/src/storage", { parentURL }, nextResolve)).toEqual({
      url: pathToFileURL(path.resolve("src/storage/index.ts")).href,
      shortCircuit: true,
    });
    expect(
      hook.resolve("./fnddsIngest/fnddsParsers.mjs", { parentURL }, nextResolve),
    ).toEqual({
      url: pathToFileURL(path.resolve("scripts/fnddsIngest/fnddsParsers.mjs")).href,
      shortCircuit: true,
    });
    expect(hook.resolve("node:fs", { parentURL }, nextResolve)).toEqual({
      url: "node:fs",
    });
    expect(nextResolve).toHaveBeenCalledWith("node:fs", { parentURL });
  });

  it("installs a fresh hook config when invoked directly", () => {
    loader.installNodeTestLoaderHooks();
    expect(mockRegisterHooks).toHaveBeenCalledTimes(2);
  });
});
