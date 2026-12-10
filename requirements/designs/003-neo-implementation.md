---
type: design
---

# Calculator NeoCloud verification

The approved OS 27 design gives the calculator a dark slate surface, a capped keypad width and an on-screen Backspace. Calculator uses the shared Fleet UIKit window and buttons. The keypad's dark appearance in both device colour schemes, type scale, colour palette and 4 × 5 grid are Calculator-specific. The window uses the browser's safe areas and VOS supplies the outer window chrome. Every production asset is served by the app and works at a revision-qualified URL.

## Approved designs and previous browser evidence

| Viewport | Approved design | Previous browser version | PNG difference |
| --- | --- | --- | --- |
| 402 × 874 | [iPhone](images/approved-os27-iphone.png) | [iPhone](images/calculator-web-iphone.png) | [iPhone diff](images/calculator-diff-iphone.png) |
| 1032 × 1376 | [iPad](images/approved-os27-ipad.png) | [iPad](images/calculator-web-ipad.png) | [iPad diff](images/calculator-diff-ipad.png) |

Both captures use `144 ÷ 12 + 3 = 15`. The differences include OS status chrome, the added border around the digit and correction keys, and the existing equals sign in the completed calculation caption.

The previous browser checks verified a 44-point Backspace at the 360 × 420 minimum, keypad and keyboard entry, the result 15, clearing, deleting the last digit, and the division-by-zero error.

## Fleet browser verification

| Window | Light OS appearance | Dark OS appearance |
| --- | --- | --- |
| iPad, 1032 × 1376 | [Keypad and result](images/calculator-fleet-ipad-light.png) | [Keypad and result](images/calculator-fleet-ipad-dark.png) |
| iPhone, 402 × 874 | [Keypad and result](images/calculator-fleet-iphone-light.png) | [Keypad and result](images/calculator-fleet-iphone-dark.png) |

The [browser checks](../../tests/browser/README.md) exercise touch and keyboard entry, the minimum window, arithmetic, recovery and direct launch. On a real NeoCloud node, the packaged app evaluated the reference expression, arithmetic with parentheses and division-by-zero errors through the agent API. The calculator also answered correctly after the node restarted.

## Related

- [Open Calculator](../stories/001-open-calculator.md)
- [Correct an entry](../stories/003-correct-an-entry.md)
