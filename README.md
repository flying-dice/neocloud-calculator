# Calculator

A house-style NeoCloud app: an iOS-style keypad (Framework7) over one stateless `calculate` operation that agents can
call too, so the keypad and an agent always give the same answer.

- `app/main.luau`: `POST api/calculate` with `{ "expression": "2 + 3 × 4" }` → `{ expression, result, display }`;
  errors `{ error, code, data? }` (1 divide by zero, 2 invalid expression, 3 too large). `GET api` describes it.
- `app/public/index.html`: the keypad, keyboard input, and the layout from the calculator design.
- Registers with the [NeoCloud desktop](https://github.com/flying-dice/neocloud-apps) at `kv://apps/registry` when the desktop is available.

## Install

In NeoCloud, use **Projects → Add from releases**. Choose GitHub, keep the default host, use app name `calculator`, enter
`flying-dice/neocloud-calculator`, and set the asset pattern to `calculator-*.tar.gz`. The repository is public. Use a
NeoCloud build with support for [resource URIs](https://github.com/flying-dice/neoc/commit/c652650ae0ad04b4f53b92e7b239993484e1ecb4)
and accept the declared modules when installing the first release.

## Releasing

Push a version tag to GitHub. GitHub Actions validates the app archive and publishes
`calculator-<version>.tar.gz` as a release asset. A tag such as `v1.2.0-rc.1` publishes a prerelease.

```sh
git tag v1.2.0
git push origin v1.2.0
```
