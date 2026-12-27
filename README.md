# Wayfare

Local-first React and TypeScript travel claims for self-drive and Grab. Run from this directory with Node 22.12+ or Node 24 and npm.

```sh
npm install
npm run dev
npm run build
npm test
```

Open the URL printed by Vite. Use localhost or HTTPS for Web Crypto. Each page load starts an empty workspace. Export before refreshing, closing or leaving the page. The tests launch installed Microsoft Edge via Playwright in isolated contexts on port 5193. On systems without Edge, install Edge or change the channel in playwright.config.ts to an installed Chromium browser. Test fixtures are generated in memory.

## English and Chinese receipts and reports

Switch between English and Simplified Chinese from the header. Grab and self-drive OCR read both languages in either mode. Check suggested seven-segment readings and gallery timestamps against the original. A timestamp inferred from a camera filename visible inside a screenshot is labelled for review. The screenshot EXIF time can differ from the original capture time.

Chinese Grab receipts can split the trip summary and stops across pages. The reader preserves the printed duration, converts times and common address terms, and uses the actual total paid. Check both stops against the original receipt before approving.

Dates display as 22 December 2026 in tables and reports. Filenames retain YYYYMMDD for sorting. Editable dates use native browser controls. Standard purposes and common terms export in English. Enter English wording when prompted for other Chinese names or notes. The report uses a temporary copy. Original files, identifiers, the file index and backups preserve original names.

## Working with claims

1. Set the default rate, currency, time zone and date preferences in Settings before creating new claims. The first workspace is created automatically at RM0.70 per KM. Existing claims keep their original rate and currency. Changing currency only changes labels. Use one currency per claim. Claim names can contain {date}.
2. In Manage claim enter the claimant, period and name. Use New claim for a clean workspace. Previous claims remain in Claim history only for this session. Archive closes the workspace to normal editing. Reopen it before continuing. Clear removes the current records and originals permanently. Delete archived claim removes that claim after confirmation.
3. Start on Self-drive claims. Upload odometer photos, toll receipts and Maps screenshots in batches. Check readings and timestamps in the chronological list. Items without a complete timestamp stay under Unsorted. Choose New journey and select the departure photo to fill the date and time. Choose an arrival photo, purpose and remarks. Add any tolls and Maps evidence. Unlink releases a document for reuse without deleting it. A manual date or time takes priority over subsequent photo changes.

   Each toll receipt is a separate record. Upload one or more files, then correct the receipt date, time and total directly in the journey or open the receipt to edit it. Check the original before approval. A single linked Maps screenshot can fill an empty single-leg route with the origin, destination and KM. If the screenshot has multiple distances, confirm the route and enter the right distance manually. The distance check compares arrival minus departure against Google Maps.

   Use Open Google Maps to check the distance. Paste a Maps link for reference and attach a screenshot. Enter the distance or check the screenshot reading before selecting it. Multiple legs and API routes are under More options. Review the photo readings and approve tolls separately. The approved Maps distance determines mileage reimbursement.
4. Upload documents accepts additional batches. Select a type and journey when known. A new batch creates separate records. Ambiguous photos may remain Other. Use the category and journey selectors to classify and link them. Move to record attaches an existing file to a placeholder, preserving the source record for review. Remove empty records explicitly if no longer needed. For replacement evidence remove the previous attachment and upload to the existing record. Removal keeps entered fields, so check or update them.
5. Missing documents links uploads to the affected record or creates the missing evidence under that journey. Open each original, compare the visible timestamp and odometer reading, correct fields, then verify the evidence. EXIF is shown separately. Verify or approve each toll before making the final journey decision. Changes to supporting records reset the journey for review.
6. Upload one transaction per Grab or toll file. In Grab claims, choose Edit to check Your Trip. The reader looks for pickup and arrival venues and times, trip KM and duration in minutes. Pickup time controls sorting. For receipts uploaded before this feature, select Retry OCR under Upload documents. Manually edited fields stay locked. Review the result against the receipt, especially for multi-stop or unreadable trips. A multipage PDF creates a single record with page-labelled text. Split unrelated transactions into separate documents first. Check actual total paid against the receipt. Itemised tolls and discounts never change this amount.
   In Grab claims, open a trip and choose Add attachment. Each image or PDF has its own optional remark. Attachments are excluded from receipt OCR. Export the claim ZIP before leaving. Grab/Attachments contains the renamed files. The Grab Claims sheet and File Index pair each attachment with its remark.

7. All records lists known local times first and groups undated or untimed records under Unsorted. Enter times as local wall-clock times. The default time zone controls generated dates. Changing time zone does not shift receipt times.
8. Estimated totals include known values on non-rejected records, including incomplete records. Missing values display as dashes. Verified totals include approved records. Final totals count approved journeys with verified evidence, approved tolls on those journeys and approved Grab payments. Mileage is rounded per journey to cents. Fuel is included. Odometer variance is informational. Decide manually after checking warnings. Claim status is a separate local administrative decision, with no identity or access control.
9. Export & download creates an Excel workbook, All Records CSV or a ZIP containing all originals and reports. Reports use a snapshot at export start. OCR failures remain in the file index. Export after all work finishes for final results. Large workbooks and ZIPs require memory proportional to the files. A report ZIP is separate from a restorable backup.

## Temporary sessions and privacy

Dexie uses a private in-memory IndexedDB implementation for each page. The app does not store claims, settings or uploads in persistent browser databases, localStorage or sessionStorage. Switching app sections or switching tabs keeps the current page active. Refresh, navigation away, closing, End session and browser tab eviction all end the workspace. Browser Back starts fresh. Larger uploads require sufficient memory. Downloads, original source files and records created by older persistent versions are not erased. This is application-level isolation, not secure device erasure. Missing items are derived from saved fields and links. Uploads use a unique claim and SHA-256 index. A single queue processes documents in each open tab. Use one tab for editing. Retry failed jobs while this session is open. Review errors before retrying. Document recognition is heuristic and can miss, misclassify or misread values. English and Simplified Chinese Tesseract assets are copied locally from npm at startup and build. PDF.js extracts selectable text and renders low-text pages for OCR. HEIC depends on the browser decoder. Check unsupported files in a compatible viewer. A failed extraction can still be reviewed manually. No document OCR service or cloud database is used.

Export a separate backup for each claim you want to keep. Import that backup manually in a future session. Store backups securely. Data and backups are not encrypted by this application. A version 1 backup contains claim.json and original blobs keyed by ID. Import checks format, relationships, CRCs and SHA-256 hashes before adding a separate copy with fresh IDs in one transaction. Only import trusted archives. Checksums detect damage and do not authenticate the sender.

## Public access on Vercel

Deploy the project root with the Vite preset. Share the production domain. Under Settings > Deployment Protection use Standard Protection to keep previews protected while allowing production visitors. Check the production URL in a signed-out private window. No database, login or API key is required. Leave both Google key variables unset for the simplest public deployment. Vercel serves the site and can receive ordinary request metadata. Document processing stays in the browser. Do not include personal receipts, exported reports or backups in the deployed project.

## Optional Google Maps and Vercel

No credentials are required for manual directions, distance entry or screenshot evidence. Opening directions shares the entered locations with Google. API requests and address suggestions also share route or address data when enabled.

- For server-side driving distance, enable Google Routes API and set ROUTES_KEY in a local .env.local or in Vercel server environment variables. Restrict this key to Routes API. Never prefix it with VITE_. The server accepts address stops only and requests driving distances, times and encoded geometry. Alternatives depend on availability and are requested for two endpoints only. Protect the endpoint with deployment access controls and rate limits before enabling a billable key. Set provider quotas. The proxy itself has no user authentication.
- For optional map rendering and autocomplete set VITE_MAPS_BROWSER_KEY to a separate public browser key restricted to the approved HTTP referrers and Maps JavaScript and Places APIs. Enable Places API (New). Restart Vite after changes. Google services require appropriate project configuration and billing. The map visualises the selected route. Attach required screenshots separately.
- Push this folder to a private repository without .env files or user documents. Import the repository in Vercel, select Vite, set install command npm install, build command npm run build and output directory dist. Use Node 24. The api/routes.ts function is deployed alongside the static assets. Set optional environment variables before building. Redeploy after configuration changes. Check Settings for configuration and try a route. Static-only hosting supports manual routes without the server function. Export a backup before switching from localhost to the deployment.

## Code guide

- src/db.ts and backup.ts handle schema, transactions and recovery.
- src/queue.ts and read.ts handle hashing, extraction, EXIF and task progress.
- src/calc.ts handles review, missing items, ordering and amounts.
- src/Maps.tsx, api/routes.ts and vite.config.ts provide browser, deployment and development routing.
- src/names.ts and export.ts generate filenames and reports.
- src/Home.tsx, Documents.tsx, Records.tsx and main.tsx implement the workspace.
- tests/claims.spec.ts exercises image and PDF recognition, corrections, missing evidence, approval, report contents, restore and narrow-screen layout.

