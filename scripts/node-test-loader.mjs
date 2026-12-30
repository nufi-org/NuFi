import fs from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const RESOLVE_SUFFIXES = [
  "",
  ".ts",
  ".tsx",
  ".js",
  ".mjs",
  ".json",
  "/index.ts",
  "/index.tsx",
  "/index.js",
];

export function resolveExistingFile(basePath) {
  for (const suffix of RESOLVE_SUFFIXES) {
    const candidate = `${basePath}${suffix}`;
    if (
      fs.existsSync(candidate) &&
      fs.statSync(candidate).isFile()
    ) {
      return candidate;
    }
  }
  return null;
}

export function resolveAliasPath(specifier) {
  if (!specifier.startsWith("@/")) return null;
  return resolveExistingFile(path.join(ROOT_DIR, specifier.slice(2)));
}

export function resolveRelativePath(specifier, parentURL) {
  if (!parentURL || !parentURL.startsWith("file:")) return null;
  if (!specifier.startsWith("./") && !specifier.startsWith("../")) return null;
  const parentDir = path.dirname(fileURLToPath(parentURL));
  return resolveExistingFile(path.resolve(parentDir, specifier));
}

export function installNodeTestLoaderHooks() {
  registerHooks({
    resolve(specifier, context, nextResolve) {
      const resolvedPath =
        resolveAliasPath(specifier) ??
        resolveRelativePath(specifier, context.parentURL);
      if (resolvedPath) {
        return {
          url: pathToFileURL(resolvedPath).href,
          shortCircuit: true,
        };
      }
      return nextResolve(specifier, context);
    },
  });
}

installNodeTestLoaderHooks();
