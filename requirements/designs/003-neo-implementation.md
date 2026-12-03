---
type: design
---

# Calculator NeoCloud verification

The approved OS 27 design gives the calculator a dark slate surface, a capped keypad width and an on-screen Backspace. The Framework7 page keeps a 4 × 5 grid and uses [Framework7 buttons](https://framework7.io/docs/button) with scoped colour variables. The backend expression evaluator and keyboard queue retain their existing behaviour.

| Viewport | Approved design | Framework7 | PNG difference |
| --- | --- | --- | --- |
| 402 × 874 | [iPhone](images/approved-os27-iphone.png) | [iPhone](images/calculator-web-iphone.png) | [iPhone diff](images/calculator-diff-iphone.png) |
| 1032 × 1376 | [iPad](images/approved-os27-ipad.png) | [iPad](images/calculator-web-ipad.png) | [iPad diff](images/calculator-diff-ipad.png) |

Both captures use `144 ÷ 12 + 3 = 15`. The differences include OS status chrome, the added border around the digit and correction keys, and the existing equals sign in the completed calculation caption.

The browser checks verified a 44-point Backspace at the 360 × 420 minimum, keypad and keyboard entry, the result 15, clearing, deleting the last digit, and the division-by-zero error.
