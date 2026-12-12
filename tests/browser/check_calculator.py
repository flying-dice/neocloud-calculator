"""Exercise the built Calculator page against the NeoCloud calculation HTTP contract."""

import argparse
from contextlib import contextmanager
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import re
from threading import Thread
import unittest
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright


PATH = "/apps/calculator/"
DEVICES = {
    "minimum": (360, 420),
    "desktop": (1280, 900),
    "desktop-small": (980, 640),
    "short-wide": (1400, 520),
    "landscape": (852, 393),
    "iphone": (402, 874),
    "ipad-11": (834, 1194),
    "ipad-13": (1032, 1376),
}
ANSWERS = {
    "(144) / (12) + (3)": 15,
    "(2) + (3) * (4)": 14,
    "(14) + (1)": 15,
    "(2) + (3)": 5,
    "(7) + (1)": 8,
    "(1) + (2)": 3,
    "(3) * (4)": 12,
}


class StaticApp(SimpleHTTPRequestHandler):
    def translate_path(self, path):
        path = urlsplit(path).path
        mounted_path = path.removeprefix(PATH) if path != PATH.rstrip("/") else "index.html"
        return super().translate_path(mounted_path)

    def log_message(self, *_):
        pass


@contextmanager
def serve(public_dir):
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(StaticApp, directory=public_dir)) as server:
        worker = Thread(target=server.serve_forever)
        worker.start()
        try:
            yield f"http://127.0.0.1:{server.server_port}"
        finally:
            server.shutdown()
            worker.join()


class BrowserChecks(unittest.TestCase):
    def setUp(self):
        self.origin = self.enterContext(serve(options.public_dir))
        self.context = browser.new_context(has_touch=True, locale="en-US", reduced_motion="reduce")
        self.addCleanup(self.context.close)
        self.context.route("**/*", self.route)
        self.errors = []
        self.requests = []
        self.fail_next = False
        self.page = self.context.new_page()
        self.page.set_default_timeout(3500)
        self.page.on("pageerror", lambda error: self.errors.append(str(error)))
        self.page.on("response", self.check_response)
        self.keypad = self.page.get_by_role("group", name="Keypad", exact=True)
        self.result = self.page.get_by_role("status", name="Result", exact=True)
        self.working = self.page.get_by_role("status", name=re.compile("^Calculation"))

    def tearDown(self):
        self.assertEqual(self.errors, [], "Unexpected browser, asset or API errors")

    def check_response(self, response):
        if response.status >= 400 and response.url != self.origin + PATH + "api/calculate":
            self.errors.append(f"{response.status} {response.url}")

    def route(self, route):
        request = route.request
        if not request.url.startswith(self.origin + "/"):
            self.errors.append(f"Unexpected external request: {request.url}")
            route.abort()
            return
        if request.url != self.origin + PATH + "api/calculate":
            route.continue_()
            return
        if request.method != "POST":
            self.errors.append(f"Unexpected calculation method: {request.method}")
            route.fulfill(status=405)
            return
        expression = request.post_data_json.get("expression")
        self.requests.append(expression)
        if self.fail_next:
            self.fail_next = False
            route.fulfill(status=503, json={"error": "Unavailable"})
        elif expression == "(8) / (0)":
            route.fulfill(status=422, json={"error": "Can’t divide by zero", "code": 1})
        elif expression in ANSWERS:
            result = ANSWERS[expression]
            route.fulfill(json={"expression": expression, "result": result, "display": str(result)})
        else:
            self.errors.append(f"Unexpected API expression: {expression}")
            route.fulfill(status=400)

    def open(self, device="minimum", theme="light", trailing_slash=True):
        width, height = DEVICES[device]
        self.page.set_viewport_size({"width": width, "height": height})
        self.page.emulate_media(color_scheme=theme)
        self.page.goto(self.origin + (PATH if trailing_slash else PATH.rstrip("/") + "?source=home#keypad"))
        expect(self.key("All clear")).to_be_visible()
        expect(self.result).to_have_text("0")

    def key(self, name):
        return self.keypad.get_by_role("button", name=name, exact=True)

    def tap(self, *names):
        for name in names:
            self.key(name).tap()

    def capture(self, name):
        if options.screenshots:
            self.page.evaluate("document.fonts.ready")
            self.page.screenshot(path=options.screenshots / f"{options.browser}-{name}.png",
                                 animations="disabled")

    def test_keypad_adapts_to_viewport_and_appearance(self):
        for device, (width, height) in DEVICES.items():
            for theme in ("light", "dark"):
                with self.subTest(device=device, theme=theme):
                    self.open(device, theme)
                    for tag in ("ui-window", "ui-button"):
                        self.assertTrue(self.page.evaluate("tag => !!customElements.get(tag)", tag), tag)
                        self.assertGreater(self.page.locator(tag).count(), 0, tag)
                    keys = self.keypad.get_by_role("button")
                    expect(keys).to_have_count(20)
                    boxes = [key.bounding_box() for key in keys.all()]
                    for box in boxes:
                        self.assertIsNotNone(box)
                        self.assertGreaterEqual(box["width"], 44)
                        self.assertGreaterEqual(box["height"], 44)
                        self.assertGreaterEqual(box["x"], 0)
                        self.assertGreaterEqual(box["y"], 0)
                        self.assertLessEqual(box["x"] + box["width"], width)
                        self.assertLessEqual(box["y"] + box["height"], height)
                    self.assertEqual(len({round(box["x"]) for box in boxes}), 4)
                    self.assertEqual(len({round(box["y"]) for box in boxes}), 5)
                    left = min(box["x"] for box in boxes)
                    right = max(box["x"] + box["width"] for box in boxes)
                    self.assertLessEqual(right - left, 600)
                    self.assertAlmostEqual((left + right) / 2, width / 2, delta=2)
                    scroll_width, scroll_height = self.page.evaluate(
                        "() => [document.documentElement.scrollWidth, document.documentElement.scrollHeight]"
                    )
                    self.assertLessEqual(scroll_width, width)
                    self.assertLessEqual(scroll_height, height)
                    surface = self.page.locator("ui-window").evaluate(
                        "(window) => getComputedStyle(window).backgroundColor"
                    )
                    self.assertEqual(surface, "rgb(28, 36, 48)")
                    for legible in (self.result, self.working):
                        # The Kit label draws its text in its shadow root.
                        drawn = "el => getComputedStyle(el.shadowRoot?.querySelector('[part=\"text\"]') ?? el).color"
                        self.assert_contrast(legible.evaluate(drawn), surface)
                    for name in ("0", "All clear", "Plus"):
                        content = self.key(name).locator('[part="content"]')
                        glyph = content.evaluate("el => getComputedStyle(el).color")
                        fill = content.locator('[part="background"] path').first.evaluate(
                            "el => getComputedStyle(el).fill"
                        )
                        if name == "Plus":
                            self.assertEqual(fill, "rgb(255, 181, 72)")
                        self.assert_contrast(glyph, fill)
                    self.capture(f"{device}-{theme}")

    def test_approved_expression_and_key_alignment(self):
        for device, width, height, keypad_y, keypad_width in (
            ("iphone", 402, 815, 312, 358),
            ("ipad", 1032, 1352, 719, 450),
        ):
            for theme in ("light", "dark"):
                with self.subTest(device=device, theme=theme):
                    self.page.set_viewport_size({"width": width, "height": height})
                    self.page.emulate_media(color_scheme=theme)
                    self.page.goto(self.origin + PATH)
                    expect(self.page.get_by_test_id("calculator-key-digit-1")).to_be_visible()
                    self.page.keyboard.type("144/12+3")
                    self.page.keyboard.press("Enter")
                    expect(self.page.get_by_test_id("calculator-result")).to_have_text("15")
                    keypad = self.page.get_by_test_id("calculator-keypad").bounding_box()
                    self.assertAlmostEqual(keypad["y"], keypad_y, delta=5)
                    self.assertAlmostEqual(keypad["width"], keypad_width, delta=2)
                    for test_id in ("calculator-key-digit-7", "calculator-key-backspace"):
                        target = self.page.get_by_test_id(test_id)
                        distances = target.evaluate("""key => {
                            const box = key.getBoundingClientRect();
                            const symbol = key.shadowRoot.querySelector('[part="image"]');
                            const text = document.createRange();
                            text.selectNodeContents(key);
                            const glyph = symbol ? symbol.getBoundingClientRect() : text.getBoundingClientRect();
                            return [glyph.width, glyph.height,
                                    Math.abs(box.x + box.width / 2 - glyph.x - glyph.width / 2),
                                    Math.abs(box.y + box.height / 2 - glyph.y - glyph.height / 2)];
                        }""")
                        self.assertGreater(min(distances[:2]), 0)
                        self.assertLessEqual(max(distances[2:]), 3)
                    self.capture(f"reference-{device}-{theme}")

    def test_title_output_and_keypad_fit_without_overlap(self):
        # The review's C1: at 980 x 640 the bottom row was cut off and the working ran into the title.
        for width, height in ((980, 640), (1400, 520), (852, 393), (360, 420), (402, 874), (1032, 1376)):
            with self.subTest(size=f"{width}x{height}"):
                self.page.set_viewport_size({"width": width, "height": height})
                self.page.goto(self.origin + PATH)
                expect(self.key("All clear")).to_be_visible()
                self.page.keyboard.type("144/12+3")
                self.page.keyboard.press("Enter")
                expect(self.result).to_have_text("15")
                expect(self.working).to_have_text("144 ÷ 12 + 3")
                self.page.evaluate("document.fonts.ready")
                # The output is fitted after the layout settles.
                self.page.wait_for_timeout(100)
                title = self.page.get_by_role("heading", name="Calculator").bounding_box()
                working = self.working.bounding_box()
                result = self.result.bounding_box()
                keypad = self.keypad.bounding_box()
                keys = [key.bounding_box() for key in self.keypad.get_by_role("button").all()]
                self.assertGreaterEqual(title["y"], 0)
                # The review's C3: the title starts where the keys start, as on the iPad card.
                self.assertAlmostEqual(title["x"], keypad["x"], delta=0.5)
                self.assertLessEqual(title["y"] + title["height"], working["y"] + 0.5)
                self.assertLessEqual(working["y"] + working["height"], result["y"] + 0.5)
                self.assertLessEqual(result["y"] + result["height"], keypad["y"] + 0.5)
                self.assertLessEqual(max(key["y"] + key["height"] for key in keys), height)
                self.assertLessEqual(self.page.locator(".calc").evaluate("el => el.scrollHeight - el.clientHeight"), 0)
                for key in keys:
                    self.assertGreaterEqual(min(key["width"], key["height"]), 44)
                    if height > 480:
                        # Above phone landscape the keys keep the card's square shape.
                        self.assertAlmostEqual(key["width"], key["height"], delta=1)
                # The result's trailing edge lines up with the keypad's, as on the card.
                self.assertAlmostEqual(result["x"] + result["width"], keypad["x"] + keypad["width"], delta=1)

    def assert_contrast(self, foreground, background):
        def luminance(rgb):
            channels = [int(channel) / 255 for channel in re.findall(r"\d+", rgb)]
            red, green, blue = (channel / 12.92 if channel <= 0.04045
                                else ((channel + 0.055) / 1.055) ** 2.4
                                for channel in channels)
            return 0.2126 * red + 0.7152 * green + 0.0722 * blue

        dark, light = sorted((luminance(foreground), luminance(background)))
        self.assertGreaterEqual((light + 0.05) / (dark + 0.05), 4.5, (foreground, background))

    def test_touch_calculates_and_corrects_an_entry(self):
        self.open(trailing_slash=False)
        expect(self.page).to_have_url(self.origin + PATH + "?source=home#keypad")
        self.tap("2", "Plus", "3", "Multiply", "4", "Equals")
        expect(self.result).to_have_text("14")
        expect(self.working).to_have_text("2 + 3 × 4")
        self.tap("Plus", "9", "Clear entry")
        expect(self.result).to_have_text("14")
        expect(self.key("Plus")).to_have_attribute("aria-pressed", "true")
        self.tap("1", "2", "Backspace", "Equals")
        expect(self.result).to_have_text("15")
        expect(self.working).to_have_text("14 + 1")
        self.tap("All clear")
        expect(self.result).to_have_text("0")
        expect(self.working).to_be_empty()
        self.assertEqual(self.requests, ["(2) + (3) * (4)", "(14) + (1)"])

    def test_touch_converts_sign_and_percentage(self):
        self.open()
        self.tap("5", "0", "Percent")
        expect(self.result).to_have_text("0.5")
        self.tap("Plus or minus")
        expect(self.result).to_have_text("-0.5")

    def test_keyboard_types_and_traverses_the_keypad(self):
        self.open()
        self.page.keyboard.type("2+3")
        self.page.keyboard.press("Enter")
        expect(self.result).to_have_text("5")
        self.page.keyboard.press("Tab")
        expect(self.key("All clear")).to_be_focused()
        self.page.keyboard.press("Space")
        expect(self.result).to_have_text("0")
        self.page.keyboard.press("Tab")
        expect(self.key("Plus or minus")).to_be_focused()

    def test_rapid_keyboard_inputs_keep_order(self):
        self.open()
        self.page.keyboard.type("1+2=*4=")
        expect(self.result).to_have_text("12")
        expect(self.working).to_have_text("3 × 4")
        self.assertEqual(self.requests, ["(1) + (2)", "(3) * (4)"])

    def test_calculation_and_transport_errors_preserve_work(self):
        self.open()
        self.tap("8", "Divide", "0", "Equals")
        expect(self.result).to_have_text("Can’t divide by zero")
        expect(self.working).to_have_text("8 ÷ 0")
        self.capture("minimum-calculation-error")
        self.tap("7")
        expect(self.result).to_have_text("7")
        expect(self.working).to_be_empty()
        self.tap("Plus", "1")
        self.fail_next = True
        self.tap("Equals")
        expect(self.page.get_by_role("alert")).to_contain_text(re.compile("try again", re.I))
        expect(self.result).to_have_text("1")
        expect(self.working).to_have_text("7 +")
        self.tap("Equals")
        expect(self.result).to_have_text("8")
        expect(self.working).to_have_text("7 + 1")
        self.assertEqual(self.requests, ["(8) / (0)", "(7) + (1)", "(7) + (1)"])

    def test_long_result_fits_and_pages_keep_separate_sessions(self):
        self.open()
        self.page.keyboard.type("1234567890123")
        expect(self.result).to_have_text("123456789012")
        scroll, width = self.result.evaluate("el => [el.scrollWidth, el.clientWidth]")
        self.assertLessEqual(scroll, width)
        self.capture("minimum-long-entry")
        second = self.context.new_page()
        second.goto(self.origin + PATH)
        expect(second.get_by_role("status", name="Result", exact=True)).to_have_text("0")
        expect(self.result).to_have_text("123456789012")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--browser", choices=("chromium", "webkit"), default="chromium")
    parser.add_argument("--browser-executable", type=Path)
    parser.add_argument("--public-dir", type=Path, default=Path(__file__).resolve().parents[2] / "app/public")
    parser.add_argument("--screenshots", type=Path)
    parser.add_argument("tests", nargs="*", help="Optional unittest test names")
    options = parser.parse_args()
    with sync_playwright() as playwright:
        browser = getattr(playwright, options.browser).launch(executable_path=options.browser_executable)
        unittest.main(argv=[__file__, "-v", *options.tests])
