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
        self.loc(".post .danger").click()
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

    def test_draft_versions_and_mobile_notices(self):
        self.p.set_viewport_size({"width": 390, "height": 844})
        self.open("ai-content")
        self.p.evaluate("""localStorage.setItem('titans:guest:draft',
            JSON.stringify({platform:"Threads",content:"Before upgrade"}))""")
        self.p.reload()
        expect(self.loc("#output")).to_have_value("Before upgrade")
        self.loc("#platform").select_option("X")
        self.loc("#output").fill("a" * 281)
        expect(self.loc("#counter")).to_contain_text("280")
        self.loc("#saveBtn").click()
        expect(self.loc("#status")).to_be_in_viewport(ratio=1)
        self.loc("#saveBtn").click()
        expect(self.loc("#versions option")).to_have_count(2)
        self.loc("#versions").select_option("1")
        self.loc("#loadVersion").click()
        expect(self.loc("#output")).to_have_value("Before upgrade")
        expect(self.loc("#platform")).to_have_value("Threads")
        self.loc("#versions").select_option("0")
        self.loc("#loadVersion").click()
        self.loc("#plan").click()
        expect(self.loc("#planCount")).to_contain_text("280")
        self.loc("#scheduleDate").fill(self.loc("#scheduleDate").get_attribute("min"))
        self.loc("#scheduleTime").fill("00:00")
        self.loc("#submit").click()
        expect(self.loc("#status")).to_contain_text("future")
        expect(self.loc("#status")).to_be_in_viewport(ratio=1)
        self.loc("#scheduleDate").fill("2099-09-09")
        self.loc("#submit").click()
        expect(self.loc("#status")).to_contain_text("Added")
        expect(self.loc("#status")).to_be_in_viewport(ratio=1)

    def test_unsaved_plans_and_edits_survive_navigation(self):
        self.open("scheduler")
        self.loc("#postContent").fill("First version")
        self.loc("#scheduleDate").fill("2099-09-09")
        self.loc("#schedulePlatform").select_option("Instagram")
        self.loc('nav a[href*="analytics"]').click()
        self.loc('nav a[href*="scheduler"]').click()
        expect(self.loc("#postContent")).to_have_value("First version")
        expect(self.loc("#schedulePlatform")).to_have_value("Instagram")
        expect(self.loc("#scheduleDate")).to_have_value("2099-09-09")
        self.loc("#submit").click()
        self.loc(".post button").first.click()
        self.loc("#postContent").fill("Updated")
        self.p.reload()
        expect(self.loc("#submit")).to_have_text("Save changes")
        self.loc("#submit").click()
        self.p.reload()
        expect(self.loc(".post p")).to_have_text("Updated")
        expect(self.loc("#postContent")).to_have_value("")

    def test_today_and_week_use_local_day(self):
        self.p.clock.set_fixed_time("2030-06-04T16:00:00Z")
        self.open("dashboard")
        self.p.evaluate("""localStorage.setItem('titans:guest:schedule', JSON.stringify([
            {id:'1',platform:'X',content:'Yesterday',scheduledAt:'2030-06-04T02:00:00Z'},
            {id:'2',platform:'X',content:'Today',scheduledAt:'2030-06-05T03:59:00Z'},
            {id:'3',platform:'X',content:'Tomorrow',scheduledAt:'2030-06-05T04:00:00Z'}
        ]))""")
        self.p.reload()
        expect(self.loc("#today")).to_have_text("1")
        self.loc("#today").click()
        expect(self.loc(".post p")).to_have_text("Today")
        with self.p.expect_download() as file:
            self.loc("#exportCalendar").click()
        data = file.value.path().read_text()
        self.assertIn("Today", data)
        self.assertNotIn("Tomorrow", data)
        self.loc('nav a[href*="dashboard"]').click()
        self.loc("#week a").nth(1).click()
        expect(self.loc(".post p")).to_have_text("Tomorrow")

    def test_filtered_inbox_guards_recipient(self):
        self.open("inbox")
        self.loc("#messageInput").fill("Only for Rahul")
        self.loc("#searchInput").fill("Sneha")
        expect(self.loc("#sendBtn")).to_be_disabled()
        expect(self.loc(".chat")).to_be_hidden()
        self.loc(".conversation:visible").click()
        expect(self.loc(".user-details h3")).to_have_text("Sneha Dhara")
        expect(self.loc("#messageInput")).to_have_value("")
        self.loc("#searchInput").fill("missing123")
        expect(self.loc("#sendBtn")).to_be_disabled()
        self.loc("#searchInput").fill("")
        self.loc('[data-filter="unread"]').click()
        self.loc(".conversation:visible").first.click()
        expect(self.loc("#sendBtn")).to_be_enabled()
        self.loc(".conversation").first.click()
        expect(self.loc("#messageInput")).to_have_value("Only for Rahul")

    def test_exit_respects_guest_and_personal_storage(self):
        self.open("scheduler")
        self.loc("#postContent").fill("Incomplete")
        self.p.evaluate("""() => {
            localStorage.setItem('titans:user:a:draft', 'personal');
            localStorage.setItem('titans:guest:platform', '"X"');
        }""")
        self.loc("#logoutBtn").click()
        self.loc("#keepGuest").click()
        self.p.wait_for_url("**/index.html")
        self.open("scheduler")
        expect(self.loc("#postContent")).to_have_value("Incomplete")
        self.loc("#logoutBtn").click()
        self.loc("#clearGuest").click()
        self.p.wait_for_url("**/index.html")
        self.assertEqual(self.p.evaluate("localStorage.getItem('titans:user:a:draft')"), "personal")
        self.assertIsNone(self.p.evaluate("localStorage.getItem('titans:guest:platform')"))
        self.open("scheduler")
        expect(self.loc("#postContent")).to_have_value("")

    def test_public_guide_and_home_links(self):
        self.p.set_viewport_size({"width": 320, "height": 800})
        self.p.goto(BASE + "index.html")
        self.assertEqual(self.p.evaluate("document.documentElement.scrollWidth"), 320)
        expect(self.loc("header nav a").last).to_have_attribute("href", "https://ahmad-portfolio-ten-psi.vercel.app/#contact")
        self.loc('footer a[href="workspace-guide.html"]').click()
        expect(self.loc("#privacy")).to_be_visible()
        expect(self.loc("#usage")).to_be_visible()
        self.assertEqual(self.p.evaluate("document.documentElement.scrollWidth"), 320)
        self.loc('a[href="signup.html"]').click()
        expect(self.loc('a[href="workspace-guide.html#privacy"]')).to_be_visible()

    def test_draft_library_preview_and_live_activity(self):
        self.open("ai-content")
        self.loc("#draftName").fill("Launch")
        self.loc("#output").fill("Version one")
        self.loc("#saveBtn").click()
        self.loc("#output").fill("Version two")
        self.loc("#saveBtn").click()
        self.loc("#newDraft").click()
        self.loc("#draftName").fill("Follow-up")
        self.loc("#output").fill("a" * 260)
        self.loc("#platform").select_option("Instagram")
        expect(self.loc("#mediaSlot")).to_be_visible()
        self.loc("#expandText").click()
        expect(self.loc("#previewText")).to_have_text("a" * 260)
        for platform in ["Facebook", "X", "Threads", "LinkedIn"]:
            self.loc("#platform").select_option(platform)
            expect(self.loc("#postPreview")).to_have_attribute("data-platform", platform)
            expect(self.loc("#mediaSlot")).to_be_hidden()
        self.loc("#saveBtn").click()
        self.loc("#duplicate").click()
        self.p.reload()
        expect(self.loc("#library option")).to_have_count(3)
        self.loc("#library").select_option(label="Launch")
        expect(self.loc("#versions option")).to_have_count(2)
        self.loc("#versions").select_option(index=1)
        self.loc("#loadVersion").click()
        expect(self.loc("#output")).to_have_value("Version one")
        other = self.context.new_page()
        other.goto(BASE + "analytics.html?demo=1")
        expect(other.locator("#draftTotal")).to_have_text("3")
        self.loc("#plan").click()
        self.loc("#submit").click()
        expect(other.locator("#planTotal")).to_have_text("1")
        expect(other.locator("#mix strong").first).to_have_text("1")

    def test_preferences(self):
        self.open("settings")
        self.loc("#setName").fill("Taylor")
        self.loc("#saveProfile").click()
        self.loc("#defaultPlatform").select_option("Facebook")
        self.open("dashboard")
        expect(self.loc("#greet")).to_contain_text("Taylor")
        self.open("ai-content")
        expect(self.loc("#platform")).to_have_value("Facebook")

    def test_manual_cloud_sync(self):
        remote = {"revision": None, "record": None}
        calls = []

        def api(route):
            data = route.request.post_data_json
            calls.append((data["action"], route.request.headers.get("authorization")))
            if data["action"] in ("push", "erase"):
                if data["revision"] != remote["revision"]:
                    return route.fulfill(status=409, json={"error": "Cloud copy changed"})
                remote.update(record=data.get("record"), revision=str(len(calls)), updatedAt="2030-01-01T00:00:00Z")
            route.fulfill(json=remote)

        self.p.route("**/api/cloud", api)
        self.open("settings")
        expect(self.loc("#cloudPanel")).to_be_hidden()
        self.open("settings", False)
        self.p.set_viewport_size({"width":390,"height":844})
        self.assertEqual(calls, [])
        self.p.evaluate("""localStorage.setItem('titans:user:a:draft', JSON.stringify([{content:'Draft one'}]))""")
        click = lambda action: self.loc('[data-action="' + action + '"]').click()
        click("check")
        click("upload")
        expect(self.loc("#cloudResult")).to_contain_text("Uploaded")
        self.assertEqual(calls[-1], ("push","Bearer mock"))
        self.p.evaluate("localStorage.clear()")
        self.p.reload()
        click("check")
        click("restore")
        expect(self.loc("#cloudResult")).to_contain_text("Restored")
        self.assertIn("Draft one",self.p.evaluate("localStorage.getItem('titans:user:a:draft')"))
        remote["revision"] = "newer"
        click("upload")
        expect(self.loc("#cloudResult")).to_contain_text("Cloud copy changed")
        expect(self.loc('[data-action="upload"]')).to_be_disabled()
        click("check")
        click("erase")
        expect(self.loc("#cloudResult")).to_contain_text("deleted")
        self.assertIsNone(remote["record"])
        self.assertEqual(self.p.evaluate("document.documentElement.scrollWidth"),390)

    def test_week_move_preserves_the_second_occurrence_of_a_repeated_hour(self):
        self.p.clock.set_fixed_time("2099-10-31T16:00:00Z")
        self.open("scheduler")
        instant = "2099-11-01T06:30:00.000Z"  # Second 01:30 in New York
        self.p.evaluate("""when => localStorage.setItem('titans:guest:schedule',
            JSON.stringify([{id:'a', platform:'X', content:'Later post', scheduledAt:when}]))""", instant)
        self.p.reload()
        card = self.loc(".movable")
        card.press("Enter")
        expect(self.loc("#moveTime")).to_have_value("01:30")
        self.loc("#moveForm button").first.click()
        expect(self.loc("#moveForm")).to_be_hidden()
        self.assertEqual(self.loc(".post time").get_attribute("datetime"), instant)
        expect(card).to_be_focused()
        card.press("Enter")
        self.loc("#moveTime").fill("02:30")
        self.loc("#moveForm button").first.click()
        expect(self.loc(".post time")).to_have_attribute("datetime", "2099-11-01T07:30:00.000Z")
        expect(card).to_be_focused()

    def test_week_cancel_returns_focus_after_the_board_refreshes(self):
        self.open("scheduler")
        self.loc("#postContent").fill("Focus me")
        self.loc("#submit").click()
        card = self.loc(".movable")
        card.press("Enter")
        expect(self.loc("#moveDay")).to_be_focused()
        self.loc("#currentWeek").click()
        self.loc("#cancelMove").press("Enter")
        self.assertTrue(card.evaluate("el => el === document.activeElement"))

    def test_week_and_drag(self):
        self.open("scheduler")
        self.loc("#openIdeas").click()
        self.loc("#themeTopic").fill("Learning together")
        self.loc("#buildWeek").click()
        expect(self.loc("#proposals textarea")).to_have_count(7)
        self.loc("#weekNetwork").select_option("X")
        self.loc("#addIdeas").click()
        expect(self.loc("#ideasStatus")).to_contain_text("Settings changed")
        self.loc("#weekNetwork").select_option("LinkedIn")
        self.loc("#proposals textarea").first.fill("Moved caption")
        self.loc("#proposals input").nth(1).uncheck()
        self.loc("#addIdeas").click()
        expect(self.loc("#postCount")).to_have_text("6 posts")
        slots = self.loc(".slot")
        slots.first.locator("button").drag_to(slots.nth(1))
        expect(slots.nth(1)).to_contain_text("Moved caption")
        slots.nth(1).locator("button").click()
        self.loc("#moveDay").fill("2099-08-07")
        self.loc("#moveTime").fill("15:45")
        self.loc("#moveForm button").first.click()
        expect(self.loc('[data-day="2099-08-07"]')).to_contain_text("15:45")
        self.assertEqual(self.calls, [])

    def test_team_review_snapshot(self):
        actions = []
        room = dict(code="test-code", owner=True, invites=["guest@example.invalid"],
                    expires=2000000000000, comments=[])
        def respond(route):
            data = route.request.post_data_json
            self.assertEqual(route.request.headers["authorization"], "Bearer mock")
            actions.append(data["action"])
            if actions[-1] == "create":
                room["caption"] = data["caption"]
                self.assertEqual(data["invites"], room["invites"])
            else:
                self.assertEqual(data["code"], room["code"])
            if actions[-1] == "comment":
                room["comments"].append(dict(by=0, text=data["note"], decision=data["decision"], at=1900000000000))
            route.fulfill(json={"closed":True} if actions[-1] == "close" else room)
        self.p.route("**/api/reviews", respond)
        self.open("ai-content",False)
        self.loc("#output").fill("Caption v1")
        self.loc("#teamPanel summary").click()
        self.loc("#invitees").fill("guest@example.invalid")
        self.loc("#shareCaption").click()
        expect(self.loc("#reviewCode")).to_have_value("test-code")
        self.loc("#output").fill("Caption v2")
        self.loc("#openReview").click()
        expect(self.loc("#snapshot")).to_have_text("Caption v1")
        self.loc("#feedback").fill("First draft")
        self.loc("#comment").click()
        expect(self.loc("#notes")).to_contain_text("First draft")
        self.loc("#endReview").click()
        expect(self.loc("#thread")).to_be_hidden()
        self.assertEqual(actions, ["create", "read", "comment", "close"])

    def test_generator_and_tags(self):
        def generate(route):
            import json
            prompt = route.request.post_data_json["prompt"]
            value = "#Studio #Creator #Studio" if "hashtag" in prompt else json.dumps(["Day "+str(n) for n in range(7)])
            route.fulfill(json={"result":value})
        self.p.route("**/api/generate", generate)
        self.open("ai-content",False)
        self.loc("#topic").fill("Product updates")
        self.loc("#tagIdeas").click()
        expect(self.loc("#tagList button")).to_have_count(2)
        self.loc("#tagList button").first.click()
        expect(self.loc("#output")).to_have_value("#Studio")
        self.loc("#saveBtn").click()
        self.open("scheduler",False)
        self.loc("#openIdeas").click()
        self.loc("#themeTopic").fill("Release")
        self.loc("#buildWeek").click()
        expect(self.loc("#ideasStatus")).to_contain_text("AI captions")
        expect(self.loc("#proposals textarea").last).to_have_value("Day 6")

    def test_recorded_competitors_and_report(self):
        self.open("analytics")
        self.loc("#entry summary").click()
        for i,hour in enumerate(["09","14","09","14","13"]):
            if i == 4:
                self.loc("#whose").select_option("other")
                self.loc("#handle").fill("Another studio")
            self.loc("#posted").fill(f"2025-01-0{i+1}T{hour}:00")
            self.loc("#views").fill("100")
            self.loc("#actions").fill("15" if hour=="14" else "5")
            self.loc("#logResult button").click()
        expect(self.loc("#bestTime")).to_contain_text("14:00")
        expect(self.loc("#competitors tr")).to_have_count(2)
        with self.p.expect_download() as result:
            self.loc("#realCSV").click()
        text = result.value.path().read_text()
        self.assertIn("another studio", text)
        self.assertNotIn("58000", text)
        self.open("scheduler")
        expect(self.loc("#weekTime")).to_have_value("14:00")

    def test_language_and_theme_persist_without_changing_form_values(self):
        self.p.set_viewport_size({"width":320,"height":790})
        self.p.goto(BASE+"index.html")
        self.loc("#toggleTheme").click()
        self.loc("#toggleLanguage").click()
        expect(self.loc("html")).to_have_attribute("lang","hi")
        self.loc("#watchDemo").click()
        expect(self.loc("h1")).to_have_text("डैशबोर्ड")
        for name in ["scheduler","analytics","ai-content","inbox","settings","dashboard"]:
            self.open(name)
            expect(self.loc("html")).to_have_attribute("data-theme","light")
            self.assertEqual(self.p.evaluate("document.documentElement.scrollWidth"),320,name)
        self.open("ai-content")
        expect(self.loc("#tone")).to_have_value("Professional")
        self.loc("#topic").fill("परियोजना")
        self.loc("#generateBtn").click()
        self.assertIn("परियोजना",self.loc("#output").input_value())
        self.loc("#saveBtn").click()
        self.loc("#toggleLanguage").click()
        expect(self.loc("html")).to_have_attribute("lang","en")
        expect(self.loc("h1")).to_have_text("AI Content")

    def test_local_media_exports(self):
        import base64
        self.open("ai-content")
        self.loc("#mediaEditor summary").click()
        png = self.p.evaluate("""() => {
            const c=document.createElement("canvas");
            c.getContext("2d").fillRect(0,0,200,100);
            return c.toDataURL().split(",")[1];
        }""")
        self.loc("#sourceMedia").set_input_files({"name":"example.png","mimeType":"image/png","buffer":base64.b64decode(png)})
        self.loc("#ratio").select_option("0.8")
        self.loc("#overlay").fill("Example")
        with self.p.expect_download() as result:
            self.loc("#exportMedia").click()
        data = result.value.path().read_bytes()
        self.assertEqual(int.from_bytes(data[16:20],"big"),864)
        self.assertEqual(int.from_bytes(data[20:24],"big"),1080)
        video = self.p.evaluate("""async () => {
            const c=document.createElement("canvas"), ctx=c.getContext("2d");
            const stream=c.captureStream(12), rec=new MediaRecorder(stream,{mimeType:"video/webm"});
            const chunks=[];
            rec.ondataavailable=e=>chunks.push(e.data);
            const done=new Promise(resolve=>rec.onstop=resolve);
            rec.start();
            for(let i=0;i<15;i++){
                ctx.fillStyle=i%2?"red":"blue";
                ctx.fillRect(0,0,300,150);
                await new Promise(resolve=>setTimeout(resolve,90));
            }
            rec.stop();
            await done;
            return btoa(String.fromCharCode(...new Uint8Array(await new Blob(chunks).arrayBuffer())));
        }""")
        self.loc("#sourceMedia").set_input_files({"name":"sample.webm","mimeType":"video/webm","buffer":base64.b64decode(video)})
        self.loc("#clipFrom").fill("0.1")
        self.loc("#clipTo").fill("0.8")
        with self.p.expect_download(timeout=10000) as movie:
            self.loc("#exportMedia").click()
        self.assertGreater(movie.value.path().stat().st_size,100)
        self.assertEqual(self.calls, [])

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
