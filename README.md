# Resume Playground

A drag-and-drop resume builder. Keep every job, project, degree and skill in a **library** on the left, each with a
**short** and a **long** version, then drag the ones you want onto the **page** on the right. Fit the result to
**1 or 2 pages** and print or save it as a PDF.

Runs three ways from the same code: a Docker container, a local dev server, or a desktop app (Electron).

## Run it

| Mode | Command | Open |
|---|---|---|
| Docker (container) | `docker compose up --build` | http://localhost:8080 |
| Local dev server | `npm install` then `npm run dev` | http://localhost:5173 |
| Desktop app | `npm install` then `npm run desktop` | opens a window |

## How to use it

| You want to… | Do this |
|---|---|
| Add a section to the page | Drag the dark **⠿** handle next to a section name (Work Experience, Education…) onto the page |
| Add an entry | Drag its **short** or **long** chip onto the page; it lands in its own section, where you drop it |
| Create a new entry | **+ Experience / + Project / + Education…** under the section, then fill in the form |
| Create a new section | **New section** at the bottom of the library: pick a type (Experience, Projects, Education, Skills, Custom) and name it |
| Write short and long versions | Click an entry name; one bullet per line in the **short** and **long** boxes |
| Switch version on the page | Hover the entry on the page and click its **short/long** chip |
| Reorder | Drag sections by their heading, or entries within a section |
| Remove from the page | Drag it back onto the library, or hover and click **×** |
| Fit to 1 or 2 pages | **Fit to: 1 page / 2 pages** scales text and spacing to fill exactly that many pages; **Manual** gives a size slider |
| Get a PDF | **Print / Save PDF**, then choose "Save as PDF" (US Letter, margins already set) |
| Back up or move your data | **Export** / **Import** a JSON file. Your work also autosaves in the browser |

The red dashed lines on the page show where page breaks fall. If the toolbar turns red, the content will not fit
the chosen page count even at the smallest text size: switch some entries to **short** or remove some.

## Project layout

| Path | What it is |
|---|---|
| `src/types.ts` | Data model: sections, entries (short + long bullets), page layout |
| `src/sample.ts` | Starting content, taken from the PDF resume |
| `src/Library.tsx` | Left panel: sections, entries, editor, draggable short/long chips |
| `src/Canvas.tsx` | The page: rendering, sorting, fit-to-pages measurement |
| `src/App.tsx` | Toolbar and the drag-and-drop rules |
| `electron/main.cjs` | Desktop window |
| `Dockerfile`, `docker-compose.yml` | Container build (static site served by nginx) |

Built with React, Vite, TypeScript and dnd-kit.
