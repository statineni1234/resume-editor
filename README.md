# Resume Playground

Build a tailored resume and cover letter for every job you apply to, typeset with **LaTeX**.

Keep every job, project, degree and skill in a **library**, each with a **short** and a **long** version.
For each application, paste the job description: the app highlights which keywords your page covers,
ranks your entries by relevance, and can **auto-tailor** the page. Drag entries on and off the page,
fit it to **1 or 2 pages**, and download the PDF. A second tab writes the matching **cover letter**.

![Resume tab: a resume tailored to a job posting, compiled with LaTeX](docs/screenshots/resume.png)

![Cover letter tab](docs/screenshots/cover-letter.png)

<sub>Screenshots use made-up example data.</sub>

**Live site:** https://statineni1234.github.io/resume-editor/ (after GitHub Pages is turned on, see below)

## Ways to run it

| Mode | Command | Open | LaTeX compiles with |
|---|---|---|---|
| GitHub Pages | nothing to install | the live site | TeX Live in your browser (WebAssembly) |
| Docker | `docker compose up --build` | http://localhost:8080 | native `pdflatex` in the container (fastest) |
| Local | `npm install` then `npm start` | http://localhost:8080 | your `pdflatex` if installed, else in-browser |
| Desktop app | `npm install` then `npm run desktop` | opens a window | your `pdflatex` if installed, else in-browser |
| Development | `npm run dev` (and `npm run server` alongside) | http://localhost:5173 | either |
| Self-contained static build | `npm run build:artifact` → `dist-artifact/` (~57 MB) | any static host | in-browser engine shipped beside the page, no outside requests |

The **LaTeX** button in the toolbar picks the compiler: automatic (server when one answers, otherwise the
browser), in-browser only, or a compile server at an address you give. The GitHub Pages site can use a Docker
container running on your machine: enter `http://localhost:8080` there.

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
| Tailor for a job | **+ New job** (copies the current page), fill in company and role, paste the job description |
| See keyword coverage | Green keywords are on your page; amber ones are missing. Bars next to library entries show relevance |
| Let it pick for you | **Auto-tailor this resume**: keeps all jobs (long for relevant, short for the rest), picks the best projects |
| Add a section or entry to the page | Drag the dark **⠿** handle (section) or the **short** / **long** chip (entry) onto the page |
| Create entries or sections | **+ Experience / + Project / …** under a section; **New section** at the bottom of the library |
| Switch an entry's version | Hover it on the page and click its **short/long** chip |
| Reorder or remove | Drag; drag back onto the library to remove, or click **×** |
| Fit to 1 or 2 pages | **Fit to: 1 page / 2 pages**; **Manual** gives a size slider |
| Write the cover letter | **Cover letter** tab. `{{company}}`, `{{role}}`, `{{name}}` fill in; **+ Add** inserts your best-matching bullets |
| Get files | **PDF** view → **Download PDF**, or **.tex** for the LaTeX source |
| Back up | Work autosaves on every change, separately for each browser and address (the GitHub page, `localhost` and the desktop app each keep their own copy). Use **Export** / **Import** to back up or move everything (all jobs) as a JSON file |

## Turning on GitHub Pages

1. Merge this branch into `main`.
2. In the repository on GitHub: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. The **Deploy to GitHub Pages** workflow runs on every push to `main` (or run it from the Actions tab).

## Project layout

| Path | What it is |
|---|---|
| `src/latex.ts` | LaTeX templates for the resume and letter, escaping, the in-TeX fit-to-pages macro |
| `src/compile.ts` | The two compilers (server and in-browser WebAssembly) and the background-compile hook |
| `src/keywords.ts`, `src/tailor.ts` | Job-description keywords, relevance scores, auto-tailor |
| `src/Library.tsx`, `src/Canvas.tsx` | Library panel and drag-and-drop page |
| `src/JobPanel.tsx`, `src/LetterTab.tsx` | Target job panel; cover letter editor and preview |
| `src/Output.tsx`, `src/PdfView.tsx` | Preview/PDF pane; draws PDFs with pdf.js |
| `server/` | Compile server (Node, no dependencies) that also serves the built app |
| `electron/main.cjs` | Desktop window; starts the compile server on a private port |
| `Dockerfile`, `.github/workflows/pages.yml` | Container with TeX Live; GitHub Pages deployment |

Built with React, Vite, TypeScript, dnd-kit, pdf.js and [Siglum](https://github.com/SiglumProject/siglum)
(TeX Live in WebAssembly, MIT).
