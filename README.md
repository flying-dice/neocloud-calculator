# Calculator

A house-style NeoCloud app: an iOS-style keypad (Framework7) over one stateless `calculate` operation that agents can
call too, so the keypad and an agent always give the same answer.

- `app/main.luau`: `POST api/calculate` with `{ "expression": "2 + 3 × 4" }` → `{ expression, result, display }`;
  errors `{ error, code, data? }` (1 divide by zero, 2 invalid expression, 3 too large). `GET api` describes it.
- `app/public/index.html`: the keypad, keyboard input, and the layout from the calculator design.
- Registers itself on the NeoCloud desktop (`apps/registry`, optional binding).

Releases: tag `vX.Y.Z`; CI stamps the version, tars `app/` as `calculator-<version>.tar.gz`, and publishes a GitLab
release that NeoCloud installs from the catalog.
