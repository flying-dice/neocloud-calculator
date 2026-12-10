---
type: story
importance: "TBD"
---

# Open Calculator

As a VOS user, I want to open Calculator from Home or a direct URL, so that I can start calculating from either place.

## Acceptance criteria

- Selecting Calculator from VOS Home opens a Calculator window.
- Visiting `/apps/calculator` opens a standalone Calculator page.
- Both entry points use the app's packaged Fleet window and keypad controls without fetching UI resources from external origins.
- At 402 × 874 and 1032 × 1376, Calculator uses the approved dark slate surface, a centered width-capped calculator, and a four-column, five-row keypad.
- At 360 × 420, all 20 keypad controls are visible without scrolling and have targets of at least 44 × 44 CSS pixels.

## Related

- [Approved OS 27 browser layout](../designs/003-neo-implementation.md)
- Design: [Keypad calculation](../designs/001-keypad-calculation.md)
