# Calculator

A house-style NeoCloud app: the approved OS 27 keypad using shared Fleet UIKit controls over one stateless `calculate` operation that agents can
call too, so the keypad and an agent always give the same answer.

- `app/main.luau`: `POST api/calculate` with `{ "expression": "2 + 3 × 4" }` → `{ expression, result, display }`;
  errors `{ error, code, data? }` (1 divide by zero, 2 invalid expression, 3 too large). `GET api` describes it.
- `src/`: the Svelte keypad on the shared Fleet UI Kit, keyboard input, and [approved OS 27 layout](requirements/designs/003-neo-implementation.md).
  `npm run build` writes the served page to `app/public/`.
- Registers with the [NeoCloud desktop](https://github.com/flying-dice/neocloud-apps) at `kv://apps/registry` when the desktop is available.

## Install

In NeoCloud, use **Projects → Add from releases**. Choose GitHub, keep the default host, use app name `calculator`, enter
`flying-dice/neocloud-calculator`, and set the asset pattern to `calculator-*.tar.gz`. The repository is public. Use a
NeoCloud build with support for [resource URIs](https://github.com/flying-dice/neoc/commit/c652650ae0ad04b4f53b92e7b239993484e1ecb4)
and accept the declared modules when installing the first release.

## Building the web assets

Use Node.js 22 and install the pinned dependencies. The build compiles the pinned Fleet UI Kit, then bundles the
Svelte app, the Kit and their notices into `app/public/` (not committed).

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run build
```

`npm run dev` serves the app with Vite; set `CALCULATOR_API_ORIGIN` to a NeoCloud node to proxy `api/calculate`.

## Releasing

Push a version tag to GitHub. GitHub Actions validates the app archive and publishes
`calculator-<version>.tar.gz` as a release asset. A tag such as `v1.2.0-rc.1` publishes a prerelease.

```sh
git tag v1.2.0
git push origin v1.2.0
```
