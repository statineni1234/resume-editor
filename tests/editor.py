"""Run after npm run build with Playwright, Chromium, pdflatex and pdftotext installed."""
import io
import os
import shutil
import subprocess
import tempfile
import unittest
import zipfile

from playwright.sync_api import expect, sync_playwright


def pdf_fonts(data):
    with tempfile.NamedTemporaryFile(suffix=".pdf") as f:
        f.write(data)
        f.flush()
        return subprocess.check_output(["pdffonts", f.name]).decode()


def pdf_text(data):
    return subprocess.check_output(["pdftotext", "-", "-"], input=data).decode().lower()


class Editor(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pw = sync_playwright().start()
        cls.browser = cls.pw.chromium.launch(executable_path=shutil.which("chromium"))

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.pw.stop()

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        server = subprocess.Popen(
            ["node", "server/index.mjs", "--port", "0", "--static",
             os.getenv("TEST_DIST", "dist"), "--data", tmp.name],
            env={**os.environ, "TMPDIR": tmp.name}, stdout=subprocess.PIPE, text=True)
        self.addCleanup(server.stdout.close)
        self.addCleanup(server.wait, 5)
        self.addCleanup(server.terminate)
        self.url = server.stdout.readline().strip().split()[-1].replace("localhost", "127.0.0.1")
        self.context = self.browser.new_context(viewport={"width": 1440, "height": 940})
        self.addCleanup(self.context.close)
        self.page = self.context.new_page()
        self.page.set_default_timeout(8000)

    def button(self, name):
        return self.page.get_by_role("button", name=name, exact=True)

    def start(self):
        self.page.goto(self.url)
        expect(self.page.locator(".disk")).to_contain_text("Saved to disk")
        self.button("+ New job").click()
        self.page.get_by_placeholder("Acme Corp").fill("Alpine")

    def test_files_and_history(self):
        self.start()
        p = self.page
        p.get_by_placeholder("Senior Data Analyst").fill("Analyst")
        p.get_by_role("tab", name="Cover letter").click()
        download = self.button("Download PDF")
        expect(download).to_be_enabled(timeout=15000)
        company = p.get_by_placeholder("Acme Corp")
        p.route("**/api/compile", lambda r: r.fulfill(status=422, json={"error": "test failure"}))
        company.fill("Bayside")
        self.assertTrue(download.is_disabled())
        expect(self.button("Retry")).to_be_visible()
        self.assertTrue(download.is_disabled())
        p.unroute("**/api/compile")
        self.button("Retry").click()
        expect(download).to_be_enabled()
        with p.expect_download() as event:
            download.click()
        self.assertIn("Bayside_Analyst", event.value.suggested_filename)
        letter = pdf_text(event.value.path().read_bytes())
        self.assertIn("bayside", letter)
        self.assertNotIn("alpine", letter)
        self.button("Applications").click()
        p.get_by_text("Read extracted PDF text").last.click()
        expect(p.locator(".app-body pre").last).to_contain_text("Bayside", timeout=12000)
        with p.expect_download() as event:
            self.button("Download & mark applied").click()
        archive = event.value.path().read_bytes()
        with zipfile.ZipFile(io.BytesIO(archive)) as files:
            self.assertEqual(len(files.namelist()), 2)
            self.assertTrue(all(f.endswith(".pdf") for f in files.namelist()))
            self.assertIn("bayside", pdf_text(next(files.read(f) for f in files.namelist() if "Cover_Letter" in f)))
        expect(p.locator(".app-body")).to_contain_text("An exact copy")
        self.button("Tracker").click()
        expect(p.get_by_label("Stage")).to_have_value("Applied")
        self.button("History").click()
        with p.expect_download() as event:
            self.button("Download original ZIP").click()
        self.assertEqual(event.value.path().read_bytes(), archive)
        self.button("Close").click()
        company.fill("Later")
        self.button("Applications").click()
        self.button("History").click()
        p.locator("section").filter(has_text="Download original ZIP").get_by_text("Restore").click()
        self.button("OK").click()
        expect(company).to_have_value("Bayside")

    def test_matching_and_edit_scope(self):
        self.start()
        p = self.page
        p.locator(".job-panel textarea").fill("Disruptions and classrooms")
        expect(p.locator(".kw-yes")).to_have_text("✓ classrooms")
        expect(p.locator(".kw-no")).to_have_text("disruptions")
        p.locator(".kw-no").click()
        self.button("Use long").click()
        expect(p.locator(".kw-yes")).to_have_text("✓ disruptions")
        p.locator(".entry-name").first.click()
        title = p.locator(".entry-editor input").first
        title.fill("Job only")
        p.get_by_role("tab", name="Cover letter").click()
        p.get_by_role("tab", name="Resume").click()
        p.locator(".entry-name").first.click()
        expect(title).to_have_value("Job only")
        self.button("Save").click()
        expect(p.locator(".sheet")).to_contain_text("Job only")
        p.locator(".job-picker select").select_option("base")
        expect(p.locator(".sheet")).not_to_contain_text("Job only")
        p.locator(".job-picker select").select_option(index=1)
        p.locator(".pin").first.click()
        self.button("Preview auto-tailor").click()
        expect(p.locator(".sheet")).to_contain_text("Job only")
        self.button("Apply changes").click()
        expect(p.locator(".pin").first).to_have_attribute("aria-pressed", "true")
        expect(p.locator(".entry").first.locator(".chip-long")).to_have_attribute("aria-pressed", "true")
        p.get_by_label("Search library").fill("disruptions")
        expect(p.locator(".entry-name")).to_have_count(1)
        p.get_by_label("Search library").fill("")
        self.button("2 pages").click()
        self.button("+ New job").click()
        self.button("Undo").click()
        expect(self.button("2 pages")).to_have_attribute("aria-pressed", "true")
        expect(p.locator(".job-picker option")).to_have_count(2)

    def test_failed_file_open_never_writes(self):
        p = self.page
        p.route("**/api/health", lambda r: r.fulfill(json={"storage": False, "ok": True, "engine": "pdfTeX"}))
        p.add_init_script("""
          window.writes = 0;
          window.showOpenFilePicker = async () => [{
            name: 'broken.json',
            requestPermission: async () => 'granted',
            getFile: async () => ({text: async () => '{"version":2,"entries":[],"sections":[]}'}),
            createWritable: async () => ({write: async () => window.writes++, close: async () => {}})
          }];
        """)
        p.goto(self.url)
        self.button("Saved in browser only").click()
        self.button("Open save file…").click()
        expect(p.locator(".disk")).to_contain_text("Save failed")
        self.button("+ New job").click()
        p.wait_for_timeout(850)
        self.assertEqual(p.evaluate("writes"), 0)

    def test_storage_quota(self):
        p = self.page
        p.route("**/api/health", lambda r: r.fulfill(json={"storage": False, "ok": True, "engine": "pdfTeX"}))
        p.add_init_script("""
          Storage.prototype.setItem = function(k, v) {
            throw new DOMException('Quota', 'QuotaExceededError');
          };
        """)
        p.goto(self.url)
        self.button("+ New job").click()
        expect(p.locator(".disk")).to_contain_text("Browser storage failed")

    def test_auto_width(self):
        p = self.page
        p.goto(self.url)
        for width in [1280, 900, 768, 390]:
            p.set_viewport_size({"width": width, "height": 844})
            if width == 390:
                p.locator(".panel-toggle").click()
            p.wait_for_function("""() => {
              const pane = document.querySelector('main').getBoundingClientRect();
              const sheet = document.querySelector('.sheet').getBoundingClientRect();
              return pane.width > 300 && sheet.left >= pane.left && sheet.right <= pane.right + 1;
            }""")
            self.assertLessEqual(p.evaluate("document.documentElement.scrollWidth"), width)
        self.button("Applications").click()
        expect(p.locator(".app-dialog")).to_be_in_viewport()

    def test_two_tabs(self):
        self.start()
        p = self.page
        expect(p.locator(".disk")).to_contain_text("Saved to disk")
        other = self.context.new_page()
        other.goto(self.url)
        expect(other.locator(".disk")).to_contain_text("Saved to disk")
        p.get_by_placeholder("Senior Data Analyst").fill("First tab")
        expect(p.locator(".disk")).to_contain_text("Saved to disk")
        other.get_by_placeholder("Acme Corp").fill("Second tab")
        expect(other.locator(".disk")).to_contain_text("Another tab")
        saved = p.request.get(self.url + "/api/doc").json()["doc"]["jobs"][-1]
        self.assertEqual((saved["company"], saved["role"]), ("Alpine", "First tab"))

    def test_slow_read_and_failure(self):
        p = self.page
        reads, writes = [], []

        def handle(route):
            if route.request.method == "GET":
                reads.append(route)
            else:
                writes.append(route)
                route.fulfill(status=204)

        p.route("**/api/doc", handle)
        p.goto(self.url)
        p.wait_for_timeout(1000)  # exceed autosave delay while GET is pending
        self.assertEqual(writes, [])
        reads[0].fulfill(status=500)
        expect(p.locator(".disk")).to_contain_text("Save failed")
        self.button("+ New job").click()
        p.wait_for_timeout(850)
        self.assertEqual(writes, [])

    def test_font_picker(self):
        self.page.goto(self.url)
        p = self.page
        font = p.get_by_label("Font", exact=True)
        expect(font).to_have_value("charter")
        # Lato's LaTeX package is only in the large texlive-fonts-extra; the browser engine always has it.
        names = {"charter": "Charter", "pagella": "TeXGyrePagella", "heros": "TeXGyreHeros", "lato": "Lato"}
        if not shutil.which("kpsewhich") or not subprocess.run(["kpsewhich", "lato.sty"], capture_output=True).stdout:
            del names["lato"]
        download = self.button("Download PDF")
        for value, embedded in names.items():
            font.select_option(value)
            expect(p.locator(".sheet .resume")).to_have_attribute("data-font", value)
            expect(download).to_be_enabled(timeout=20000)
            with p.expect_download() as event:
                download.click()
            self.assertIn(embedded, pdf_fonts(event.value.path().read_bytes()), value)
        p.get_by_role("tab", name="Cover letter").click()
        expect(p.get_by_label("Font", exact=True)).to_have_value(list(names)[-1])
        expect(p.locator(".letter")).to_have_attribute("data-font", list(names)[-1])


if __name__ == "__main__":
    unittest.main()
