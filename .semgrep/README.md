# Semgrep

Semgrep runs locally against the project's TypeScript and JavaScript sources; the configured scan does not upload source or findings. Rule sets are divided into general JS/TS checks and React Native / Expo checks under `rules/`. Every rule has positive and negative fixtures under `tests/`.

## Install

```sh
python -m pip install -r .semgrep/requirements.txt
```

## Run

```sh
npm run semgrep
npm run semgrep:files -- src/path/to/file.tsx scripts/example.mjs
npm run semgrep:test
npm run semgrep:ci
```

The full scan targets `src/`, `scripts/`, `dish-pipeline-data/`, `__mocks__/`, and root-level JS/TS configuration files. It checks `.ts`, `.tsx`, `.js`, `.jsx`, `.mjs`, and `.cjs`; the latter two are included because the repository uses them for JavaScript tooling. Only generated output and dependencies are excluded in `.semgrepignore`. Scan output includes severity, rule ID, file, line, and taint trace locations when Semgrep reports them. The CI command displays all findings and fails on `ERROR` findings or scanner errors; `WARNING` findings remain visible without failing the job.
