Feature: Calculator in Fleet UIKit
  Scenario: The standalone keypad adapts to the window and appearance
    Given I open Calculator at /apps/calculator/
    When I view it at 360 × 420, on a phone, or on an 11-inch or 13-inch iPad
    Then the centered keypad has four columns and five rows with 20 touch targets at least 44 × 44
    And the whole keypad fits without scrolling
    And the approved slate surface and amber operators keep readable contrast under both OS appearances
    And Fleet components load from the app origin

  Scenario: The title, the output and the keypad fit a short window without overlapping
    Given I calculate 144 ÷ 12 + 3 at 980 × 640, 1400 × 520, 852 × 393, 360 × 420, on a phone or on a 13-inch iPad
    Then the working reads 144 ÷ 12 + 3 under the title, over the result, which sits over the keypad
    And every key is inside the window without scrolling, at least 44 × 44, and square above 480 points tall

  Scenario: Touch calculations show working and accept corrections
    Given I open Calculator
    When I tap 2 + 3 × 4 =
    Then the result is 14 and the working shows 2 + 3 × 4, without "="
    When I continue with + 9 and tap Clear entry
    Then Plus is pending and the previous result is still displayed
    When I enter 12, tap Backspace, and tap Equals
    Then the result is 15
    When I tap All clear
    Then the result is 0 and the working is empty

  Scenario: The keyboard enters arithmetic and activates focused controls
    Given I open Calculator with a keyboard
    When I type 2+3 and press Enter
    Then the result is 5
    When I use Tab to focus All clear and Space to activate it
    Then the result is 0

  Scenario: A failed calculation preserves working and can be retried
    Given I enter 8 ÷ 0
    When I tap Equals
    Then the result explains division by zero and the working shows 8 ÷ 0
    When I enter 7
    Then a fresh calculation displays 7
    When the API rejects the next attempt to evaluate 7 + 1
    Then the display keeps 1 and announces that the key press failed
    When I tap Equals again
    Then the result is 8

  Scenario: A long entry still fits in a compact window
    Given Calculator is open at 360 × 420
    When I type 1234567890123
    Then all 12 allowed digits are visible

  Scenario: Percent conversion and sign changes apply to the displayed entry
    Given I open Calculator
    When I tap 5, 0, and Percent
    Then the result is 0.5
    When I tap Plus or minus
    Then the result is -0.5

  Scenario: Rapid keyboard input runs in order
    Given I open Calculator
    When I quickly type 1+2=*4=
    Then Calculator evaluates 1 + 2 before evaluating 3 × 4
    And the result is 12
