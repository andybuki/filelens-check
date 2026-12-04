# FileLens Check

**What is your file hiding?** A free web page that shows the GPS location,
camera and date hidden in a photo and removes them, and tells you what a file
really is — for example an Android app (APK) disguised as `invitation.jpg`.

**→ https://andybuki.github.io/filelens-check/**

Available in 15 languages: English, العربية, Deutsch, Español, Français,
हिन्दी, Italiano, 日本語, 한국어, Polski, Português, Русский, Türkçe,
Українська, 简体中文.

![FileLens Check](assets/og.png)

- **Private by design:** everything runs in your browser. The page's security
  policy blocks every network request (`connect-src 'none'`), so files cannot
  be uploaded. No cookies, no analytics, no third-party scripts or fonts.
- **Lossless cleaning:** removes EXIF, XMP, IPTC and comments from JPEG, PNG
  and WebP without re-compressing the image. JPEG keeps only its orientation
  so photos are not shown sideways.
- **Fake-file check:** reads the file's first bytes to find its real type and
  warns about mismatched or double extensions (`bill.pdf.apk`), hidden
  right-to-left characters in names, scripts in PDFs and macros in Office
  files.

Not an antivirus: it does not compare files with virus databases.

It is the web companion of [FileLens](https://play.google.com/store/apps/details?id=app.com.filelens&referrer=utm_source%3Dgithub%26utm_medium%3Dreadme),
an Android file manager that does all of this automatically when you share or
open a file.

## What it checks

All checks are in [`src/core.js`](src/core.js) (detection) and
[`app.js`](app.js) (photo metadata via exifr).

**Real file type**, from the file's bytes, not its name:

| Group | Recognised types |
| --- | --- |
| Programs | Android app (APK), Android code (DEX), Windows program (EXE/DLL), Linux/Android native program (ELF), Java program (JAR), web page (HTML, or text with a `<script>` tag near the start), script starting with `#!` |
| Documents | PDF, Word (DOCX), Excel (XLSX), PowerPoint (PPTX), old Office (DOC/XLS/PPT), EPUB |
| Archives | ZIP, RAR, 7-Zip, GZIP |
| Media | JPEG, PNG, GIF, WebP, HEIC/AVIF, MP4/MOV, MP3, OGG/Opus |

APK, JAR, Office and EPUB all start like a ZIP, so for ZIPs the entry names
decide (`AndroidManifest.xml` + `classes*.dex` = APK, `word/` = Word, and so on).

**Findings:**

| Finding | Severity | Example |
| --- | --- | --- |
| Program with another extension | danger | an APK named `wedding_invitation.jpg` |
| Other type mismatch | warning | a ZIP named `notes.txt` |
| Double extension on a program | danger | `bill.pdf.apk` |
| Right-to-left characters in the name | danger | `invitation[U+202E]gpj.apk` shown as `invitationkpa.jpg` |
| Program with its correct extension | warning | `app.apk`: fine from a store, risky from a chat |
| PDF with JavaScript, a launch action or embedded files | warning | `/JavaScript`, `/Launch`, `/EmbeddedFile` |
| PDF that runs an action when opened | info | `/OpenAction` |
| Office file with macros | danger | `vbaProject.bin` inside a DOCX/XLSX/PPTX |

**Photos** (JPEG, PNG, WebP, HEIC): GPS location, date taken, camera make and
model, owner name and serial number, editing software, caption, and an embedded
preview thumbnail. Location, metadata and thumbnail can be removed from JPEG,
PNG and WebP; HEIC is shown but not cleaned.

**Limits:** no virus signatures, sandbox or full parsers. The PDF checks are a
byte search, so a keyword inside a compressed object stream is missed. Old
Office files (DOC/XLS) are not checked for macros. Ideas and false positives
are welcome as [issues](https://github.com/andybuki/filelens-check/issues).

## Run it locally

A small Node script (no dependencies) builds one static page per language
into `_site/`:

```bash
node scripts/build.mjs                      # Node 22+
python3 -m http.server 8000 -d _site        # then open http://localhost:8000
```

## Tests

```bash
npm test                                   # byte-level logic + translation checks (Node 22+)
npm install --no-save playwright && npx playwright install chromium
npm run e2e                                # build, then a real browser; fails on any network request
python3 scripts/make_fixtures.py           # regenerate synthetic test files (Pillow)
```

## How it is built

| File | What it does |
|---|---|
| `src/core.js` | Real file type from magic bytes, risk findings (as codes), lossless JPEG/PNG/WebP metadata removal. No DOM, no network. |
| `app.js` | Page logic: reads the file locally, shows localized findings, offers the cleaned download. |
| `src/page.html` | Page template with `{{placeholders}}`. |
| `i18n/*.json` | All texts, one file per language. `en.json` is the reference. |
| `scripts/build.mjs` | Renders a page per language with `hreflang` links, writes `sitemap.xml`, and fails if a translation misses a key or a `{placeholder}`. |
| `vendor/exifr.umd.js` | [exifr](https://github.com/MikeKovarik/exifr) 7.1.3 (MIT), served from this site, used to read the metadata. |

Pushes to `main` build and deploy to GitHub Pages (`.github/workflows/pages.yml`);
only the built site is published, not tests or fixtures.

## Translations

Copy `i18n/en.json` to a new file, set `meta` (name, URL path, `hreflang`,
text direction, Google Play `hl`) and translate the values. Keep the
`{placeholders}` and the small HTML tags (`<strong>`, `<code>`, `<em>`).
`node scripts/build.mjs --check` tells you what is missing. Corrections by
native speakers are very welcome.

## License

[MIT](LICENSE). exifr is MIT-licensed, see `vendor/exifr.LICENSE`.
