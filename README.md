# Resume Playground

Build a tailored resume and cover letter for every job you apply to, typeset with **LaTeX**.

Keep every job, project, degree and skill in a **library**, each with a **short** and a **long** version.
For each application, paste the job description: the app highlights which keywords your page covers,
ranks your entries by relevance, and can **auto-tailor** the page. Drag entries on and off the page,
fit it to **1 or 2 pages**, and download the PDF. A second tab writes the matching **cover letter**.

![Resume tab: a resume tailored to a job posting, compiled with LaTeX](docs/screenshots/resume.png)

![Cover letter tab](docs/screenshots/cover-letter.png)

![The four resume fonts: Charter, Palatino, Helvetica and Lato](docs/screenshots/fonts.png)

<sub>Screenshots use made-up example data.</sub>

**Live site:** https://statineni1234.github.io/resume-editor/ (nothing to install; redeploys on every push to `main`)

## Ways to run it

| Mode | Command | Open | LaTeX compiles with |
|---|---|---|---|
| GitHub Pages | nothing to install | the live site | TeX Live in your browser (WebAssembly) |
| Local | `npm install` then `npm start` | http://localhost:8080 | your `pdflatex` if installed, else in-browser |
| Desktop app | `npm install` then `npm run desktop` | opens a window | your `pdflatex` if installed, else in-browser |
| Development | `npm run dev` (and `npm run server` alongside) | http://localhost:5173 | either |
| Self-contained static build | `npm run build:artifact` → `dist-artifact/` (~57 MB) | any static host | in-browser engine shipped beside the page, no outside requests |
| iPhone / Android app | `npm run build:mobile`, then `npx cap open ios` or `npx cap open android` (see below) | the app | TeX Live in WebAssembly inside the app, on the phone, offline |

The **LaTeX** button in the toolbar picks the compiler: automatic (server when one answers, otherwise the
browser), in-browser only, or a compile server at an address you give. The GitHub Pages site can use the server from
`npm start` running on your machine: enter `http://localhost:8080` there.

## How fast compiling works

| Technique | Where | Effect |
|---|---|---|
| Instant HTML preview while you edit; the PDF compiles in the background | app | no waiting while dragging and typing |
| Fit-to-pages runs **inside TeX** in one pass (`\rfit` binary-searches the size on a scratch box) | template | 1 compile instead of 6–8 |
| Unchanging preamble precompiled into a format file (`mylatexformat`) | server | ~2.5× faster per compile |
| In-browser engine caches its preamble format and downloaded packages | browser | only the first compile downloads |
| Results cached by content hash; edits made mid-compile cancel the stale compile | both | repeat views are instant |

Measured in this project's test container: server compiles take 0.15–0.35 s; in-browser compiles take
about 2–3 s after a first load of about 12 s (engine and fonts download once, then the browser caches them).

## How to use it

| You want to… | Do this |
|---|---|
| Tailor for a job | **+ New job** copies the current layout and pins, starts with shared wording and the base letter, and clears tracking details. Fill in company, role and job description |
| See keyword coverage | Green keywords match the selected short or long versions. Click a keyword to find matching wording and add it or switch versions |
| Let it pick for you | Pin entries to keep their versions. Choose **Preview auto-tailor**, check the proposed order, coverage and changes, then apply or cancel |
| Add a section or entry to the page | Search the library by title, skill or bullet. Click a short or long chip, or drag entries and sections onto the page |
| Create entries or sections | **+ Experience / + Project / …** under a section; **New section** at the bottom of the library |
| Edit an entry or your name & contact | Click it, edit, then **Save** (or Ctrl+S). Nothing changes on the resume until you save; **Cancel** throws the edits away. Entry drafts survive switching tabs and jobs in this session. Save before reloading or downloading |
| Tidy the left panel | **▾ / ▸** folds a section (or **Fold all / Expand all**); **«** hides the whole panel for more page room; drag the bar between the panel and the page to resize it (double-click resets). Clicking outside an open editor closes it |
| Undo / redo | **Ctrl+Z** / **Ctrl+Shift+Z** (Cmd on a Mac), or **↶ ↷** in the toolbar. A burst of typing undoes as one step |
| Switch an entry's version | Hover it on the page and click its **short/long** chip |
| Reorder or remove | Drag; drag back onto the library to remove, or click **×** |
| Change the font | **Font** in the toolbar: Charter (default), Palatino, Helvetica or Lato. It applies to the resume and cover letter of every job |
| Fit to 1 or 2 pages | **Fit to: 1 page / 2 pages**; **Manual** gives a text-size slider (50–200%) |
| Zoom the page | **Fit** follows the available width. Use **− / +** or Ctrl + scroll for manual zoom |
| Write the cover letter | **Cover letter** tab. `{{company}}`, `{{role}}`, `{{name}}` fill in; **+ Add** inserts your best-matching bullets |
| Check it against an ATS | **ATS check** (next to Edit / PDF) reads the compiled PDF as plain text, the way applicant tracking systems do, and checks: readable text, name/email/phone/LinkedIn, standard section headings, reading order, dates on every job, one date style, joined letters or split words, length, and which job keywords made it into the text |
| Enter dates | Pick a start and end **month and year** from drop-downs, or tick **Present**. Old typed dates are read automatically; **Type instead** allows free text. Library sections list the newest entries first. |
| Get files | **Download PDF** waits for the current version to compile. The adjacent menu contains the LaTeX source |
| Keep your work | The toolbar shows the save destination, pending writes and conflicts |

## Applications

On **Base resume**, saving an entry updates its shared wording. For another job, saving an entry creates a job-specific version. **Use shared wording** removes that override. Name, contact details and section names are shared. **Remove from resume** changes only the current page. **Delete everywhere** removes the library entry from every job.

Open **Applications** for three views.

- **Review** checks company, role, letter placeholders, draft status, keyword coverage and page fit. Read the text extracted from each compiled PDF. **Download both PDFs** creates a ZIP containing only the two PDFs. **Download & mark applied** also records the application date and stage. Neither action submits an application.
- **Tracker** filters jobs by employer, role or stage. Expand a job for its posting URL, deadline, application and interview dates, and notes.
- **History** stores the last 30 automatic snapshots, named versions and archived ZIPs in this browser’s IndexedDB. Restoring a version replaces all jobs. Download an archived ZIP to retrieve the original files even after changing the library. Keep important ZIPs separately because clearing site data deletes this history.

## Mobile app (iOS and Android)

The phone app compiles LaTeX **on the device**, with the same engine as the web version: TeX Live compiled to
WebAssembly, with every file it needs packed into the app (~58 MB). It needs no network, server or downloads,
and makes the same PDF as the web version.

| | iOS | Android |
|---|---|---|
| App shell | Capacitor (`ios/`) | Capacitor (`android/`) |
| LaTeX engine | TeX Live WebAssembly in WKWebView | TeX Live WebAssembly in Android WebView |
| Network needed to compile | No | No |
| Download PDF / Export | Opens the share sheet (Save to Files, Mail, …) | Opens the share sheet (Drive, Gmail, …) |
| Where your work is saved | Inside the app; removed only if you delete the app | Same |
| Get a build without installing anything | **Actions → Mobile apps** → `resume-playground-ios-simulator` (Simulator only) | **Actions → Mobile apps** → `resume-playground-android` (an APK you can install) |
| Build it yourself | macOS with Xcode, Node 24+ | Android Studio, Node 24+ |

```bash
npm install
npm run build:mobile      # builds the page, packs the TeX engine into dist-mobile/, copies it into ios/ and android/
npx cap open android      # or: npx cap open ios
```

Then press **Run** in Android Studio or Xcode. To put it on an iPhone, pick your Apple developer team under
**Signing & Capabilities** in Xcode; to publish it, use Xcode's **Archive** and Android Studio's **Generate Signed Bundle**.

Why not native `pdflatex`? iOS doesn't let apps run separate programs, so TeX would have to be rewritten as a
library, and Android would need its own separate build. The WebAssembly engine already runs in both phones' web views.
Measured on an emulated Pixel 7: the first compile takes about 5 s after the app opens. Later ones are faster.

## Where your work is saved

| Running it as | Saved to | Notes |
|---|---|---|
| Desktop app | `resume.json` in the app's data folder | Plus daily backups |
| `npm run server` | `./data/resume.json` (`--data` or `DATA_DIR` to change) | Plus daily backups |
| GitHub page, Chrome or Edge | A save file you pick once (**Saved in browser only → Create save file…**) | Written on every change. When you come back, click **Reconnect** once (a browser rule). On another computer, **Open save file…** |
| GitHub page, other browsers | This browser only | The app asks the browser not to evict it, but clearing browsing data erases it: use **Export** |

The editor compares saved copies before writing. If they disagree, open the warning in the toolbar and export your changes first. You can then load the saved version or explicitly keep the current copy. If another tab changed browser storage, export your work and reload. A failed read pauses automatic writes.

Restart the Node server when upgrading. Saves require the revision from the latest read (`If-Match`) or `If-None-Match: *` for a new file. The server keeps the previous 30 versions alongside daily backups. **File → Export JSON** includes all jobs, overrides and tracking details. Browser history and PDF archives stay separate.

## Fonts for a local `pdflatex`

| Font | Comes from | Debian / Ubuntu package |
|---|---|---|
| Charter (default) | TeX Live's recommended fonts | `texlive-fonts-recommended` |
| Palatino, Helvetica | TeX Gyre | `tex-gyre` |
| Lato | the `lato` package | `texlive-fonts-extra` |

MacTeX and a full TeX Live include all four. The in-browser engine downloads any of them on first use.

## Regression checks

Run `npm test` for server storage checks and `npm run build` for the production app. With Python Playwright, Chromium, native pdfLaTeX and Poppler’s `pdftotext` and `pdffonts` installed, run `python3 tests/editor.py -v`. The suite starts a temporary server and uses isolated data for each test. The Editor checks workflow runs these checks on pull requests.

## Compile server security

The compile server treats every document as untrusted, because LaTeX can read files.

| Protection | Setting |
|---|---|
| TeX can't read or write outside its work folder, or run programs | `openin_any=p`, `openout_any=p`, `shell_escape=f` on every run |
| Other websites can't use the server or read its results | Only the GitHub Pages site and the mobile apps get CORS access (add more with `RESUME_ALLOWED_ORIGINS=https://a.example,https://b.example`). The API answers only to `localhost` and IP addresses, which stops DNS-rebinding sites from posing as the server |
| Other devices on your network can't reach it | Listens on `127.0.0.1` (`RESUME_HOST` changes it) |
| Saved work answers to this computer only | `/api/doc` accepts only `localhost`, `127.x.x.x` and `::1` (add names with `RESUME_ALLOWED_HOSTS`) |

To use it from another device on purpose, run with `RESUME_HOST=0.0.0.0` and add that device's page origin to
`RESUME_ALLOWED_ORIGINS`. Anyone on that network can then compile documents on your machine and read or replace
your saved resume, so only do this on a network you trust.

## GitHub Actions

| Workflow | Runs on | What it does |
|---|---|---|
| **Deploy to GitHub Pages** (`pages.yml`) | every push to `main`, or by hand | Builds the app and publishes the live site |
| **Mobile apps** (`mobile.yml`) | pushes and pull requests that change the app, or by hand | Builds the Android APK and the iOS Simulator app as downloadable artifacts |
| **Editor checks** (`checks.yml`) | pull requests, or by hand | `npm test`, the production build and the browser test suite |

On a fork, turn the site on under **Settings → Pages → Build and deployment → Source: GitHub Actions**.

## Project layout

| Path | What it is |
|---|---|
| `src/latex.ts` | LaTeX templates for the resume and letter, escaping, the in-TeX fit-to-pages macro |
| `src/compile.ts` | The two compilers (server and in-browser WebAssembly) and the background-compile hook |
| `src/keywords.ts`, `src/tailor.ts` | Job-description keywords, relevance scores, auto-tailor |
| `src/ats.ts`, `src/AtsView.tsx` | ATS check: reads the compiled PDF back as plain text and lists what to fix |
| `src/Applications.tsx`, `src/history.ts` | Applications review, tracker and version history (IndexedDB) |
| `src/store.ts`, `src/persist.ts`, `src/validate.ts` | App state, saving to disk or a save file, checks on loaded files |
| `src/dates.ts`, `src/DateRangeInput.tsx` | Month/year date pickers and newest-first sorting |
| `src/pdfCache.ts` | Finished compiles kept in memory and IndexedDB, so the same LaTeX never compiles twice |
| `src/Library.tsx`, `src/Canvas.tsx` | Library panel and drag-and-drop page |
| `src/JobPanel.tsx`, `src/LetterTab.tsx` | Target job panel; cover letter editor and preview |
| `src/Output.tsx`, `src/PdfView.tsx` | Preview/PDF pane; draws PDFs with pdf.js |
| `server/` | Compile server (Node, no dependencies) that also serves the built app |
| `electron/main.cjs` | Desktop window; starts the compile server on a private port |
| `tests/` | Server storage tests (`npm test`) and the browser test suite (`tests/editor.py`) |
| `.github/workflows/` | Pages deployment, mobile builds, editor checks (see above) |
| `ios/`, `android/`, `capacitor.config.json`, `src/mobileShare.ts` | Mobile apps (Capacitor); share-sheet downloads |

Built with React, Vite, TypeScript, dnd-kit, pdf.js and [Siglum](https://github.com/SiglumProject/siglum)
(TeX Live in WebAssembly, MIT).
