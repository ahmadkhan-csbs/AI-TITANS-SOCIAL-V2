"""Offline browser regressions. No real accounts, model calls or messages."""
import os
import unittest
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
BASE = "https://local.test/"
FIREBASE = """
export const auth = {currentUser: window.fakeUser, authStateReady: async () => {}};
export const provider = {};
export const sdk = {
    onAuthStateChanged(auth,fn) { fn(auth.currentUser); },
    signOut: async () => { window.signedOut = true; },
    signInWithEmailAndPassword: async () => ({user:window.fakeUser}),
    createUserWithEmailAndPassword: async () => ({user:window.fakeUser}),
    sendEmailVerification: async () => { throw new Error("Offline"); },
    updateProfile: async () => {},
    sendPasswordResetEmail: async () => { window.sent = true; }
};
"""

class Workspace(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pw = sync_playwright().start()
        cls.browser = cls.pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.pw.stop()

    def setUp(self):
        self.context = self.browser.new_context(timezone_id="America/New_York")
        self.context.add_init_script("""
            const uid = sessionStorage.getItem('test-user') || 'a';
            window.fakeUser = {
                uid, emailVerified: uid !== "unverified", displayName: uid,
                getIdToken: async () => 'mock', providerData: [{providerId:'password'}]
            };
        """)
        self.errors = []
        self.calls = []
        self.context.route("**/*", self.route)
        self.p = self.context.new_page()
        self.p.set_default_timeout(5000)
        self.p.on("pageerror", lambda error: self.errors.append(str(error)))
        self.p.on("dialog", lambda dialog: dialog.accept())
        self.loc = self.p.locator

    def route(self, route):
        url = route.request.url.split("?")[0]
        if not url.startswith(BASE):
            return route.abort()
        if url.endswith("/firebase/firebase.js"):
            return route.fulfill(body=FIREBASE, content_type="text/javascript")
        if url.endswith("/api/generate"):
            self.calls.append(route.request.headers.get("authorization"))
            return route.fulfill(status=503, json={"error": "Unavailable"})
        path = (ROOT / url[len(BASE):]).resolve()
        if ROOT in path.parents and path.is_file():
            return route.fulfill(path=path)
        return route.abort()

    def tearDown(self):
        self.context.close()
        self.assertEqual(self.errors, [])

    def open(self, name, demo=True):
        self.p.goto(BASE + name + ".html" + ("?demo=1" if demo else ""))
        expect(self.loc("#workspace")).to_be_visible()

    def test_demo_to_dashboard(self):
        self.p.goto(BASE + "index.html")
        self.loc("#watchDemo").click()
        self.loc('nav a[href*="ai-content"]').click()
        self.loc("#topic").fill("Launch event")
        self.loc("#platform").select_option("Threads")
        self.loc("#generateBtn").click()
        self.assertIn("Launch event", self.loc("#output").input_value())
        self.loc("#plan").click()
        expect(self.loc("#schedulePlatform")).to_have_value("Threads")
        self.assertIn("Launch event", self.loc("#postContent").input_value())
        self.loc("#submit").click()
        expect(self.loc(".post")).to_have_count(1)
        with self.p.expect_download() as file:
            self.loc("#exportCalendar").click()
        self.assertIn("SUMMARY:Post on Threads", file.value.path().read_text())
        self.loc(".post button").first.click()
        self.loc("#postContent").fill("Updated")
        self.loc("#submit").click()
        self.loc('nav a[href*="dashboard"]').click()
        expect(self.loc("#total")).to_have_text("1")
        expect(self.loc(".post p")).to_have_text("Updated")
        expect(self.loc("#draft")).to_contain_text("Launch event")
        self.assertEqual(self.calls, [])

    def test_account_boundaries_and_failure(self):
        self.open("ai-content", False)
        self.loc("#topic").fill("A workshop")
        self.loc("#generateBtn").click()
        expect(self.loc("#status")).to_contain_text("local template")
        self.assertEqual(self.calls, ["Bearer mock"])
        self.loc("#output").fill("My text")
        self.loc("#generateBtn").click()
        expect(self.loc("#status")).to_contain_text("Kept your original")
        self.loc("#saveBtn").click()
        self.p.evaluate("sessionStorage.setItem('test-user','b')")
        self.open("ai-content", False)
        expect(self.loc("#output")).to_have_value("")
        self.open("ai-content")
        expect(self.loc("#output")).to_have_value("")
        self.p.evaluate("sessionStorage.setItem('test-user','a')")
        self.open("ai-content", False)
        expect(self.loc("#output")).to_have_value("My text")

    def test_unverified_and_failed_resend(self):
        self.p.goto(BASE + "login.html")
        self.p.evaluate("sessionStorage.setItem('test-user','unverified')")
        self.p.goto(BASE + "dashboard.html")
        self.p.wait_for_url("**/login.html?verify=1")
        self.loc("#email").fill("test@example.com")
        self.loc("#password").fill("example-password")
        self.loc("#loginBtn").click()
        self.p.wait_for_function("window.signedOut === true")
        expect(self.loc("#errorMessage")).to_contain_text("Verify your email")

    def test_registration_and_recovery(self):
        self.p.goto(BASE + "signup.html")
        for field, value in [("name","Tester"), ("email","demo@example.com"),
                             ("password","example-password"), ("confirmPassword","incorrect")]:
            self.loc("#" + field).fill(value)
        self.loc("#signupBtn").click()
        expect(self.loc("#errorMessage")).to_contain_text("do not match")
        self.loc("#confirmPassword").fill("example-password")
        self.loc("#signupBtn").click()
        self.p.wait_for_function("window.signedOut === true")
        expect(self.loc("#errorMessage")).to_contain_text("Account created")
        self.p.goto(BASE + "login.html")
        self.loc("#email").fill("demo@example.com")
        self.loc("#forgotPassword").click()
        self.p.wait_for_function("window.sent === true")

    def test_failed_storage_preserves_editor(self):
        self.p.add_init_script("Storage.prototype.setItem = () => {throw new Error('full')}")
        self.open("ai-content")
        self.loc("#output").fill("Unsaved")
        self.loc("#plan").click()
        expect(self.loc("#status")).to_contain_text("Could not save")
        expect(self.loc("#output")).to_have_value("Unsaved")

    def test_schedule_validation_and_history(self):
        self.open("scheduler")
        self.p.evaluate("""localStorage.setItem('titans:guest:schedule', JSON.stringify([{
          id:'1', platform:'X', content:'Past post', scheduledAt:'2020-01-01T15:00:00Z'
        }]))""")
        self.loc("#period").select_option("past")
        self.loc(".post button").first.click()
        self.loc("#scheduleDate").fill("2099-03-08")
        self.loc("#scheduleTime").fill("02:30")
        self.loc("#submit").click()
        expect(self.loc("#status")).to_contain_text("does not exist")
        self.loc("#scheduleTime").fill("12:00")
        self.loc("#submit").click()
        expect(self.loc("#period")).to_have_value("future")
        self.loc("#search").fill("unrelated")
        expect(self.loc("#scheduledList")).to_contain_text("No matching")
        self.loc("#search").fill("past")
        self.loc(".danger").click()
        expect(self.loc(".post")).to_have_count(0)

    def test_caption_edits_preserve_both_occurrences_of_a_repeated_hour(self):
        self.open("scheduler")
        # On this day New York observes 01:30 twice, first in EDT and then in EST.
        for hour in ("05", "06"):
            instant = f"2099-11-01T{hour}:30:00.000Z"
            self.p.evaluate("""when => localStorage.setItem('titans:guest:schedule',
                JSON.stringify([{id:'a', platform:'X', content:'Original', scheduledAt:when}]))""", instant)
            self.p.reload()
            self.loc(".post button").first.click()
            expect(self.loc("#scheduleTime")).to_have_value("01:30")
            self.loc("#postContent").fill("New caption")
            self.loc("#submit").click()
            expect(self.loc(".post p")).to_have_text("New caption")
            expect(self.loc(".post time")).to_have_attribute("datetime", instant)
            with self.p.expect_download() as file:
                self.loc("#exportCalendar").click()
            self.assertIn(f"DTSTART:20991101T{hour}3000Z", file.value.path().read_text())
        self.loc(".post button").first.click()
        self.loc("#scheduleTime").fill("02:30")
        self.loc("#submit").click()
        expect(self.loc(".post time")).to_have_attribute("datetime", "2099-11-01T07:30:00.000Z")

    def test_cross_tab_edit_conflict(self):
        self.open("scheduler")
        self.loc("#postContent").fill("Original")
        self.loc("#submit").click()
        self.loc(".post button").first.click()
        other = self.context.new_page()
        other.goto(BASE + "scheduler.html?demo=1")
        other.locator(".post button").first.click()
        other.locator("#postContent").fill("Revised")
        other.locator("#submit").click()
        self.loc("#submit").click()
        expect(self.loc("#status")).to_contain_text("another tab")
        expect(self.loc(".post p")).to_have_text("Revised")

    def test_analytics(self):
        self.open("analytics")
        self.loc("#filter").select_option("X")
        expect(self.loc("#rows tr")).to_have_count(1)
        with self.p.expect_download() as result:
            self.loc("#downloadCSV").click()
        data = result.value.path().read_text()
        self.assertIn("X,1200", data)
        self.assertNotIn("Threads", data)
        self.p.evaluate("window.print = () => window.printed = true")
        self.loc("#downloadPDF").click()
        self.assertTrue(self.p.evaluate("window.printed"))

    def test_inbox(self):
        self.open("inbox")
        self.loc("#searchInput").fill("nobody-123")
        expect(self.loc("#matches")).to_contain_text("No matching")
        self.loc("#searchInput").fill("")
        self.loc("#messageInput").fill("First draft")
        self.loc(".conversation").nth(1).press("Enter")
        expect(self.loc("#messageInput")).to_have_value("")
        self.loc("#fileUploader").set_input_files({"name":"sample.txt","mimeType":"text/plain","buffer":b"example"})
        self.loc("#sendBtn").click()
        expect(self.loc("#chatMessages")).to_contain_text("sample.txt")
        self.loc(".conversation").first.click()
        expect(self.loc("#messageInput")).to_have_value("First draft")

    def test_preferences(self):
        self.open("settings")
        self.loc("#setName").fill("Taylor")
        self.loc("#saveProfile").click()
        self.loc("#defaultPlatform").select_option("Facebook")
        self.open("dashboard")
        expect(self.loc("#greet")).to_contain_text("Taylor")
        self.open("ai-content")
        expect(self.loc("#platform")).to_have_value("Facebook")

    def test_navigation_at_three_widths(self):
        for width in (320,768,1280):
            self.p.set_viewport_size({"width":width,"height":800})
            for name in ("dashboard","ai-content","scheduler","analytics","inbox","settings"):
                self.open(name)
                self.assertEqual(self.p.evaluate("document.documentElement.scrollWidth"),width,name)
                expect(self.loc("nav a:visible")).to_have_count(6)
                expect(self.loc("nav [aria-current]")).to_have_count(1)

if __name__ == "__main__":
    unittest.main()
