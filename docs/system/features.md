# Features

Every feature of IPMATS (InfraWatch PH), page by page. Each entry says what it is called in the app, why it exists,
who uses it, what it does, and what it touches. API routes are relative to `/api`.

- Exact rights per role: [roles-and-permissions.md](roles-and-permissions.md)
- Tables and columns: [database.md](database.md)
- Step-by-step flows: [workflows.md](workflows.md)

The app has four parts:
- **Public portal** (`/`, `/projects`, `/map`, `/report-status`): open to everyone, no account. Top navigation bar.
- **Staff workspace** (`/app/...`): for signed-in, approved Admins, DPWH Personnel and Auditors. Left sidebar.
- **PACC portal** (`/pacc/...`): for signed-in PACC accounts only (Presidential Anti-Corruption Commission). Left
  sidebar, the same look as the staff workspace. See [PACC portal](#pacc-portal) below.

**Page switches (checklist #22).** Every page's code is loaded on first use (lazy pages). While it loads, the
sidebar (or the public top navigation) and the top bar stay where they are, with the new page already highlighted;
only the content area shows a skeleton shaped like the page that opens: counters and charts for a dashboard, filters
and table rows for a list, one large panel for a map, header, badges and tabs for a project page, fields for a form
(`lib/routeSkeleton.js` `skeletonFor`, `components/common/RouteSkeleton.jsx`; a `Suspense` boundary inside
`WorkspaceShell` and `PublicLayout`). Inside a project page, a tab switch keeps the project header and tabs and shows
the skeleton only in the tab (`routeKey` gives a project and its tabs one key, so the project is not reloaded; the
tab has its own boundary in `ProjectLayout`). The first load after sign-in still shows a full-page skeleton until
the account is known.

---

## Public portal

The portal exists for transparency: anyone can see where DPWH projects in Occidental Mindoro are, who builds them,
what they cost and how far along they are, without signing in. It shows only public fields. A project's flag is
shown only after an auditor has confirmed or overridden it ("Under review" before that). The automatic flag and its
reasons, audit findings, finance records, phases, progress reports and logs are never sent to it (enforced by the database, see
[roles-and-permissions](roles-and-permissions.md#3-row-level-security-the-real-enforcement-point-for-reads)).
The one finance exception (031) is the project's **liquidation**: the summary and the receipts the Auditor accepted,
computed by the API (see the drawer below).

Accounts waiting for approval, or declined, see the same portal with a status banner at the top.

Anyone can also report a problem on a project to PACC, anonymously and with photo proof
([Magsumbong](#magsumbong--report-a-problem)), and later check the report's status with a tracking code
([Check a report](#check-a-report)). Reports, their counts and their contents are never shown on the portal.

### Dashboard (public landing page)
- **In the UI:** "Dashboard" in the top bar; page at `/`.
- **Why:** gives a visitor the whole picture on one page.
- **Who:** everyone.
- **What it does:**
  - **Search box:** a name or municipality search that opens the Projects page with the results.
  - **Four counters:** Total projects, On-going, Completed and Delayed.
  - **Project map:** see [Project map](#project-map-public) below.
  - **Project cards:** see [Projects](#projects-public) below. Clicking a card opens the project drawer on the map.
- **Touches:**
  - Page: `pages/public/PortalHome.jsx`.
  - API: `GET /public/stats`, `/public/map`, `/public/projects`, `/public/projects/:id`.
  - Data: view `v_public_projects`, table `site_images` (public rows).

### Projects (public)
- **In the UI:** "Projects"; page at `/projects`.
- **Why:** lets a visitor find a specific project.
- **Who:** everyone.
- **What it does:** a grid of project cards with paging. You can search by name, Project ID, municipality,
  barangay or contractor, and filter by status or municipality. The filters are kept in the address, so a filtered
  list can be shared. Clicking a card opens the Project map with that project selected. A Completed project's
  status reads "Completed – awaiting verification" (at most 99 %) or "Completed – verified" (100 %), from
  `v_public_projects.completion_verified_at` (030); the public never sees the verification history.
- **Touches:** `pages/public/PublicProjectsPage.jsx`, `components/public/ProjectCardGrid.jsx`;
  `GET /public/projects`; `v_public_projects`.

### Project map (public)
- **In the UI:** "Project Map"; page at `/map` (also embedded on the Dashboard).
- **Why:** shows where the money is being spent, on a map of the province.
- **Who:** everyone.
- **What it does:**
  - **Map:** an OpenStreetMap map with one pin per project, coloured by the **auditor-reviewed flag** (Green,
    Yellow, Red), or gray "Under review" while no auditor has reviewed the current flag, and a colour legend. The
    flag comes from `projects.public_flag` (migration 021); the unreviewed automatic flag never reaches the portal.
    The project cards and the drawer show the same flag next to the status.
  - **Project drawer:** clicking a pin opens a drawer over the map (a bottom sheet on phones). The map stays
    usable, the selected pin is highlighted, and the map centres on it. The drawer shows:
    - Project ID and type, and the title.
    - The 360° viewer, or a slim "No 360° photo published yet" line.
    - Status and physical progress, with start and target dates (a Completed project reads "Completed – awaiting
      verification" or "Completed – verified", see [Completion verification](#completion-verification)).
    - Contract cost.
    - **Bidding** (032, `components/public/PublicBidding.jsx`, `GET /public/projects/:id/bidding`): the abstract
      of bids, newest round first. Each round shows its number, status, opening date and ABC; an **open** round
      shows "Bidding open" and "The bids are shown once they are evaluated." (the API sends no bids for it). Once a
      round is no longer open (evaluated, awarded or failed): every bidder with its amount, eligibility (and the reason a bid failed), rank and the
      "Winner"; a failed round shows the reason for the failure of bidding, an awarded one its award date. No ids,
      round notes or names of DEO staff are sent. "No bidding is recorded for this project." when there is none
      (for example a project registered with its contractor). If the call fails, the rest of the drawer still
      shows, with a "Try again" link.
    - **Liquidation** (031, `components/public/PublicLiquidation.jsx`): the % liquidated with a bar, the money
      released (disbursed + expenses), the amount backed by accepted receipts, the amount not yet liquidated, an
      "Over-liquidated by ₱X" note when accepted receipts exceed the records, and the **accepted receipts** (amount,
      record type, receipt date, description, a PDF or image icon from the file type, and an "Open" link to the file
      in a new tab, valid for 10 minutes). Submitted and returned receipts are never sent, nor the file name, the
      uploader, the reviewer or the review note. "No accepted receipts yet." when there are none. If the call fails,
      the rest of the drawer still shows, with a "Try again" link.
    - Location, office and contractor, with the contractor's standing badge and its reason (Good standing, Under
      watch, Red record, No record yet), judged on the public data only: reviewed flags and the PACC cases PACC
      made public ([Contractors](#contractors)).
    - **PACC case status**, only when PACC switched "show status to public" on for the project's open case:
      "Under PACC investigation" or "Case filed", next to the status and flag. Nothing else about the case is
      shown (no respondents, charges or report counts), and resolved or dismissed cases show nothing. It appears
      in the drawer only, never on project cards or map pins.
    - A **"Magsumbong / Report a problem"** button (see below).
  - **Closing and sharing:** close with the X, the Escape key, or a click on the map. The open project is kept in
    the address (`?project=<id>`), so it can be linked to. A **recenter** button moves the map back to the project.
  - **Staff link:** signed-in, approved staff also get **View full project**, which opens the staff project page.
- **Touches:**
  - Pages and components: `pages/public/PublicMapPage.jsx`, `components/public/PublicProjectMap.jsx`,
    `ProjectDrawer.jsx`, `components/map/ProjectMap.jsx`, `components/viewer360/PanoramaViewer.jsx`.
  - API: `GET /public/map`, `GET /public/projects/:id`, `GET /public/projects/:id/liquidation` (031),
    `GET /public/projects/:id/bidding` (032).
  - Data: `v_public_projects` (including `pacc_public_status`, migration 024), `site_images` (every photo; public
    as soon as it is uploaded); files in the `panoramas` bucket through expiring signed links; accepted
    `finance_receipts` (read by the API with the service role) in the `finance-receipts` bucket.

### 360° viewer
- **In the UI:** the photo panel in the project drawer (and in the staff pages).
- **Why:** Objective 2 — lets people see the actual site condition, not just a pin.
- **Who:** everyone. Every uploaded photo is public (no approval step).
- **What it does:** shows an equirectangular (2:1) panorama in an interactive viewer (drag to look around, zoom,
  full screen). When a project has several public photos, buttons with the inspection dates switch between them.
- **Touches:** `components/viewer360/PanoramaViewer.jsx` (Pannellum).

### Magsumbong / Report a problem
- **In the UI:** the **"Magsumbong / Report a problem"** button at the bottom of the project drawer (on the
  Dashboard map and the Project Map; a project card opens the map with the drawer, so it works from the Projects
  page too). It opens a dialog.
- **Why:** an independent, anonymous channel for the public to tell PACC about a project that looks wrong.
- **Who:** everyone, with or without an account. The report is anonymous even for a signed-in visitor: the
  browser sends it without the sign-in token (`anonymous: true` in `lib/api.js`), and the API route does not look
  at sign-in at all.
- **What it does:**
  - **Form:** the kind of problem (site doesn't match the photos, substandard materials, overpricing or ghost
    project, work not being done, other), a description (20–2000 characters, with a live counter) and **1 to 3
    proof photos** (JPEG, PNG or WebP, up to 10 MB each, with previews). The browser checks these first; the
    server checks again and its message is the one shown.
  - **Notice:** "No name, account or location is saved. Photo details such as GPS are removed." and that false
    reports may be dismissed.
  - **On the server:** the photos pass the format check, then are re-encoded (orientation applied, first frame
    only, at most 2560 px wide, JPEG) so all EXIF/XMP/IPTC metadata such as GPS, date and camera is dropped. Files
    get random names in the private `citizen-reports` bucket. The report keeps the project, category,
    description, status, the submission **date only** (Asia/Manila, no time) and a keyed hash of the tracking code.
    No IP, user agent, account or session is stored or logged, and nothing goes to the activity log.
  - **Tracking code:** after sending, the dialog shows a 10-character code (`XXXXX-XXXXX`) with a Copy button
    and "Save this code; it is shown only once." Only the Done button closes this screen (Esc, a click outside and
    the corner X do nothing, so the code is not lost by accident), and the "Check a report" link opens in a new tab.
    Closing the dialog discards the code; the browser does not keep it.
  - **Limits:** 3 reports per day per connection and 1 per project per day per connection (HTTP 429 "Too many
    reports from this connection today. Please try again tomorrow."). See
    [roles-and-permissions → rate limits](roles-and-permissions.md#permission-matrix).
  - **Where it goes:** only to PACC ([PACC inbox](#pacc-inbox)). A report never changes the project's
    Green/Yellow/Red flag.
- **Touches:**
  - Components: `components/public/ProjectDrawer.jsx`, `components/public/ReportProblemModal.jsx`, `lib/pacc.js`.
  - API: `POST /public/projects/:id/reports` (multipart: `category`, `description`, `proof` × 1–3).
  - Server code: `routes/publicReports.js`, `controllers/citizenReportsController.js`,
    `services/citizenReports.js`, `middleware/anonymousLimits.js`.
  - Data: `citizen_reports`, `citizen_report_files`, bucket `citizen-reports`.
- **Known limits:** hosting providers (Render, Vercel, Supabase) keep their own request logs with IPs and exact
  times, and Supabase Storage records an exact `created_at` per proof photo. Each photo's record
  (`citizen_report_files.storage_path`) points to its Storage object, so someone with both database access (for
  example the Supabase project owner) and the hosting request logs could match an upload time to a logged request
  and link an IP to a report. IPMATS's own API and the Admin role in the app cannot. IPMATS cannot control the
  providers' logs.

### Check a report
- **In the UI:** "Check a report" link in the portal footer; page at `/report-status`.
- **Why:** a reporter can follow up without identifying themselves.
- **Who:** anyone with a tracking code.
- **What it does:** the visitor types the code (upper or lower case, with or without the dash; the box formats it
  as `XXXXX-XXXXX` and drops characters that cannot be in a code). The page shows the status — **Received**
  (PACC has not looked at it yet), **Under review** (PACC opened it or attached it to a case) or **Closed** —
  and the date it was sent. Once closed, it also shows PACC's outcome (**Valid**, **Invalid** or **Duplicate**).
  Like the report itself, the check is sent without the sign-in token.
  At most 20 checks per hour per connection, failed ones included (HTTP 429 "Too many checks. Please try again
  later.").
- **Touches:** `pages/public/CheckReportPage.jsx`, `lib/pacc.js` (`formatTrackingCodeInput`);
  `POST /public/reports/status` with the JSON body `{ "code": "…" }` (the code is never in the URL, because hosting
  providers log request paths next to the IP; the answer is never cached); `citizen_reports` (looked up by the
  code's hash).

### Sign in, Register and Awaiting approval
- **In the UI:** "Sign in" (top right), the Register page (`/register`), the Awaiting approval page
  (`/account-pending`).
- **Why:** staff need accounts. Objective 1 asks for secure login and registration.
- **Who:** DPWH personnel, auditors and PACC Investigators register. Anyone with an account signs in.
- **What it does:**
  - **Register:** a four-step form asks for account type, name/email/office/position, optional profile photo and
    required government ID image, then password and confirmation. Auditor and PACC requests default to National
    Government Offices. Every registration creates a request, not an account with access (see
    [registration and approval](roles-and-permissions.md#registration-and-approval)).
    - The request is sent as sign-up metadata that the `handle_new_user` trigger reads: `requested_role`,
      `agency_id` and `position`. The profile photo is optional and kept on the device until the account is
      approved. Applicants can choose a government ID image or take a photo with the device camera. The required
      ID is uploaded to private storage during registration, before email confirmation, using a one-use upload
      capability; the confirmation email verifies the address and does not ask applicants to upload the ID again.
      The success screen reports whether the server received the ID and offers a retry if it did not.
  - **Sign in:** shows a 5-second entry screen, then opens the staff dashboard (the PACC dashboard for a PACC account). Accounts without a role go to the public portal instead. Suspended accounts see a
    suspension message.
  - **Awaiting approval:** shows the status of the request or the
    reason it was declined.
- **Touches:**
  - Pages: `pages/auth/LoginPage.jsx`, `RegisterPage.jsx`, `AccountPendingPage.jsx`, `context/AuthContext.jsx`.
  - Supabase Auth (sign-up, sign-in), and `POST /auth/verification-document`, `GET /me`, `POST /me/avatar`, `GET /reference` (office list),
    `GET /reference/contractors` (company list). The sign-up metadata is built by `lib/contractor.js`
    `signUpMetadata()`.
  - Data: `profiles` (created by the `handle_new_user` trigger), `agencies`, `contractors`, bucket `avatars`.

---

## Staff portal

Sidebar items appear only for the roles that can use them. "All staff" = Admin, DPWH Personnel and Auditor.

### Dashboard
- **In the UI:** "Dashboard" (`/app`).
- **Why:** each role starts the day with what matters to them.
- **Who:** all staff. The heading and shortcut buttons differ per role.
- **What it does:**
  - **Shortcuts per role:**
    - Admin: access requests, flags, map, reports.
    - Personnel: submit progress, map, record disbursements, register a project.
    - Auditor: review flagged projects, map, audit reports, fund utilization.
  - **Counters:** registered projects, average completion, disbursed amount, remaining balance.
  - **Lists:** recently updated projects.
  - **Charts:** flags, status, planned vs actual progress, flags per municipality, contract vs disbursed.
  - **Personnel only:** "Findings assigned to you", where they can report on their corrective actions.
- **Touches:**
  - Pages: `pages/shared/DashboardPage.jsx`, `DashboardCharts.jsx`, `components/audit/AssignedFindings.jsx`.
  - API: `GET /projects/stats`, `/projects`, `/dashboard/performance`, `/dashboard/financial`, `/findings/assigned`.
  - Data: `v_project_summary`, `audit_findings`.

### Project Management
- **In the UI:** "Project Management" (`/app/projects`), "Register project", and the project page with seven tabs.
- **Why:** Objective 1 — one central record of every project: office, contractor, budget, duration and location.
- **Who:** all staff view. Only DPWH Personnel register and edit (migration 027). **Nobody deletes a project**
  (migration 033): its records stay for audits and PACC investigations.
- **What it does:**
  - **List:** search by name, Project ID or contractor. Filter by municipality, barangay, office, contractor,
    status and type. Sort, and page through the results.
  - **Register / Edit form:** name, type, office, contractor, contract reference, municipality and barangay,
    location, approved budget (ABC), contract amount, Notice to Proceed, duration, fund source and status.
    - Location is picked on a map: search a place, click, or drag the pin. Points outside Occidental Mindoro are
      refused, in the browser and again by the API.
    - Once a project has 360° photos, nobody can move its location, the System Administrator included (027):
      "The project location cannot be changed once 360° photos are on file." To fix a wrong location, the Admin
      deletes the photos, then Personnel edit the location and upload the photos again. Every location change is
      recorded in the activity log with the old and new coordinates. Saving the form with the same coordinates does
      not count as a move.
    - The **Project ID is created by the database** (e.g. `26OM0332`) and cannot be changed. A dialog shows it
      after saving.
    - The target completion date is computed as NTP + duration.
    - The contract amount cannot exceed the approved budget.
    - **After a bidding award (032):** the contractor and the contract amount are read-only, each with the note "The
      contractor and contract amount were set by the bidding award." (the form reads `contract_locked` from
      `GET /projects/:id/bidding`; the API also answers 409 with that message to a different value). While a round
      is in progress the contractor field says the award sets it. Projects without an award are edited as before.
      See [Bidding](#bidding-project-tab).
    - The status is **automatic** (Not started, On-going, Delayed, Completed). When registering a project, staff
      may choose Automatic, Not started or On-going as the starting status; the next evaluation (a progress
      report, a photo, or the daily check) recalculates it from the Notice to Proceed and progress. Completed is
      never chosen by hand: it is set once every phase is at 100%, with a completion date and a final as-built
      photo. The Suspended and Terminated statuses were removed (no project used them); editing a project
      cannot set a status.
    - **Completed – awaiting verification / Completed – verified (030):** a Completed project shows at most 99 %
      and the status "Completed – awaiting verification" until both the Auditor and PACC verify it, then 100 % and
      "Completed – verified" ([Completion verification](#completion-verification)). The labels are on the project
      header and Overview, the project list, Progress and Financial Monitoring, the flag review queue, the map
      panel, the contractor list, the contractor dashboard, the PACC investigation page and the public cards and
      drawer (`StatusBadge` with `completion_verified_at`). The status at a past flag check stays "Completed".
    - **Progress locked:** once verified, the header shows "Progress locked" and the Phases & progress and 360°
      images tabs hide their editing buttons with the message "This project's completion was verified; its
      progress and photos can no longer change." Finance records and documents can still be added. On the Edit
      form the actual completion date is disabled, with the same message (other fields stay editable).
  - **Project page tabs:** Overview, Bidding, Phases & progress, Finance, 360° images, Flag & audit, Documents
    (described below). Auditors see a "Read-only" label. The editing buttons of every tab (phases, progress, adding finance
    records, photo upload and mark final, document upload) are shown to Personnel only; the Admin keeps the
    delete buttons.
  - **PACC case status (staff):** while the project has a non-closed PACC case, the project header and the list
    rows show a chip, "Under PACC investigation" or "Case filed" (`pacc_case_status`, 027), whether or not PACC
    shows the status on the public portal. Only the status, never the case contents.
  - **No delete:** projects are never deleted (033); the database refuses it.
- **Touches:**
  - Pages and components: `pages/dpwh/ProjectsPage.jsx`, `ProjectFormPage.jsx`, `project/ProjectLayout.jsx`,
    `project/OverviewTab.jsx`, `components/map/LocationPicker.jsx`, `components/projects/PaccCaseChip.jsx`,
    `lib/permissions.js`.
  - API: `GET/POST /projects`, `GET/PATCH /projects/:id`, `GET /reference`,
    `GET /projects/:id/deletion-request`, `POST /projects/:id/deletion-requests`,
    `POST /deletion-requests/:requestId/cancel`.
  - Data: `projects`, `project_pacc_status` (029; was `projects.pacc_case_status`), `v_project_summary`, `project_deletion_requests`,
    `municipalities`, `barangays`, `agencies`, `contractors`.
  - The place search uses the public OpenStreetMap Nominatim service.

### Bidding (project tab)
- **In the UI:** the project tab "Bidding" (`/app/projects/:id/bidding`, 032), between Overview and Phases &
  progress.
- **Why:** a record of how each contract was awarded (instructor checklist: "Bidding of project contract"), and the
  public abstract of bids.
- **Who:** DPWH Personnel record the bidding. The Admin and the Auditor read it; a contractor reads it on its own
  company's projects (read only); PACC reads it on its investigation page; the public reads the abstract of bids.
  Exact rules: [roles-and-permissions.md, footnote 18](roles-and-permissions.md).
- **What it does:**
  - **Summary:** "Not yet awarded" (no contractor), the round in progress, "Awarded in round N to <contractor> at
    ₱X" (the contractor and contract amount come from the award), or, for a project registered with its
    contractor, "This project already has a contractor." (no round can be opened).
  - **Rounds** (newest first): round number, status chip (Open, Evaluated, Awarded, Failure of bidding), the
    opening date of bids, the ABC (the approved budget when the round was opened), notes, the reason for a failure
    of bidding, and "Awarded to … at ₱X on <date> by <name>".
  - **Bids table** per round: contractor (with "Winner" on the awarded bid, and a line when the contractor is now
    inactive), rank (passed bids by amount, lowest = 1; equal amounts share a rank), bid amount with an "Above the
    ABC" warning, and the eligibility chip (Pending, Passed, Failed) with its note.
  - **Personnel buttons**, shown from the API's `permissions` and each round's `actions`, so the page never offers
    what the API would refuse:
    - **Open a bidding round** (opening date of bids, notes) when the project has no contractor and no round in
      progress. **Edit round** (opening date, notes) while it is open.
    - **Add bid** while the round is open: a contractor from the active contractors that have no bid in the round
      yet (new bidders are added on the Contractors page first) and the amount; a bid above the ABC can be
      recorded, with a warning that it cannot pass. **Change** (amount) and **remove** a bid while the round is
      open.
    - **Eligibility** (open or evaluated round): passed, failed with a reason (5–500 characters), or back to
      pending while the round is open. A bid above the ABC cannot pass ("A bid above the ABC cannot pass.").
    - **Evaluate** (open round): switched off, with the reason under the round, until every bid is passed or
      failed ("Set every bid to passed or failed before evaluating."); a confirmation says the bids can then no
      longer be added, changed or removed.
    - **Award** (evaluated round): switched off with the API's reason (for example a tie for the lowest amount, or
      "This project already has a contractor."). The confirmation names the contractor and amount and explains
      that the award sets the project's contractor and contract amount, that the round becomes final, and that the
      two can no longer be changed in the project form (contract changes go through variation orders). It awards
      the rank-1 passed bid only.
    - **Failure of bidding** (open or evaluated round) with a reason (5–500 characters); a new round can then be
      opened. Awarded and failed rounds are final: no buttons.
  - Every dialog shows the API's message when it refuses (for example "This bidding round is closed." after
    someone else closed it), and every write answers with the whole bidding, which the tab shows at once. After
    an award the project header and Overview reload with the new contractor.
  - **PACC:** the same rounds and bids, read-only, on the [Investigation page](#investigation-page).
  - **Public:** the abstract of bids in the project drawer ([Project map (public)](#project-map-public)).
- **Touches:**
  - Pages and components: `pages/dpwh/project/BiddingTab.jsx`, `components/bidding/BiddingRounds.jsx`,
    `components/public/PublicBidding.jsx`, `pages/dpwh/ProjectFormPage.jsx` (the lock), `pages/pacc/PaccProjectPage.jsx`;
    helpers in `lib/bidding.js`.
  - API: `GET /projects/:id/bidding`, `POST /projects/:id/bidding/rounds`, `PATCH /bidding/rounds/:roundId`,
    `POST /bidding/rounds/:roundId/bids`, `PATCH` / `DELETE /bidding/bids/:bidId`,
    `POST /bidding/rounds/:roundId/evaluate`, `/fail`, `/award`; `GET /public/projects/:id/bidding`;
    `GET /pacc/projects/:id` (`bidding`).
  - Data: `bidding_rounds`, `bids`, the database function `award_bidding_round` (sets the round awarded and the
    project's `contractor_id` and `contract_amount` in one transaction), `projects`, `contractors`.

### Progress Monitoring
- **In the UI:** "Progress Monitoring" (`/app/progress`) and the project tab "Phases & progress".
- **Why:** Objective 3 — track progress phase by phase, and prove every change with photos.
- **Who:** all staff view. Only DPWH Personnel set up phases and submit progress (contractor accounts were removed
  in 034; Personnel do that work).
- **What it does (035):**
  - **Points, not percentages.** A phase's **weight** is its share of the project in whole points (the weights total
    100) and its progress is the **points done**: Site Preparation `8 / 15` means 8 of its 15 points. The overall
    completion is the **sum of the points**, a whole number, at most 99 until the completion is verified.
  - **Phase table:** points done, the points the schedule expects today (`Planned today`, amber when behind), planned
    and actual dates. No progress bars and no decimals.
  - **Set up / edit phase plan:** a template for the project type is filled in; weights are whole numbers 1–100 and
    must total 100 points. A phase with points done cannot be removed, and its weight cannot go below its points.
  - **Submit progress update:** a whole-number points field per phase (`0` to its weight). Change only the phases
    with new work. Each **changed phase** then asks for:
    - **What was finished** — a short note, 5–500 characters;
    - **1–3 photos** that prove the points (JPEG, PNG or WebP, up to 10 MB each; at most 15 per report).
    Fewer points than the last report needs a reason in the remarks. The new overall is shown before saving. The form
    is multipart (`payload` JSON + `photos_<phase id>`); the photos are stored in the private `progress-photos` bucket
    with their phase, shown to staff and PACC through links that expire after an hour, never to the public.
  - **Report history:** each report shows what changed (`5 / 15 → 8 / 15`), the note and that phase's photos, plus all
    phases at that date. Reports from before 035 show their description and photos as before.
  - **Completed and verified:** a Completed project shows "Completed – awaiting verification" (99 at most). Once
    verified the tab hides "Edit phase plan" and "Submit progress update" and shows the lock message.
  - **Phase materials & quantities (042–043):** the project "Materials" tab keeps planned quantities, quantities reported
    on receipt item lines (043), and dated installed/used entries separate. Receipts marked as including phase materials
    must itemize at least one purchase line linked to an existing planned
    phase material (043) and displayed beside the receipt image and Auditor review controls in the Finance tab. A subtotal
    difference is a warning only; it does not decide the receipt or change liquidation. Personnel may attach up to
    three private site photos to an installed/used entry (043); signed links and thumbnails are staff-only.
- **Touches:**
  - Pages and components: `pages/dpwh/ProgressPage.jsx`, `project/ProgressTab.jsx`,
    `components/progress/ReferencePhotosInput.jsx`, `ReportPhotos.jsx` (`PhaseChanges`, `SnapshotBreakdown`);
    helpers in `lib/progress.js`.
  - Phase materials: `pages/dpwh/project/MaterialsTab.jsx`; `GET/POST /projects/:id/materials`,
    `POST /projects/:id/materials/:materialId/entries`; tables `phase_materials`, `phase_material_entries` (042),
    `finance_receipt_items`, `phase_material_photos` (043); private bucket `phase-material-photos` (043).
  - API: `GET/PUT /projects/:id/phases`, `GET/POST /projects/:id/progress`, `GET /projects`.
  - Data: `project_phases` (`points`, trigger `project_phases_points`), `progress_updates` (`phase_changes`),
    `progress_photos` (`phase_id`), bucket `progress-photos`, `projects.overall_progress`.

### Financial Monitoring
- **In the UI:** "Financial Monitoring" (`/app/finance`) and the project tab "Finance".
- **Why:** Objective 4 — follow budgets, payments and fund use, and spot payments running ahead of the work.
- **Who:** all staff view. Personnel add records (027: not the Admin). Admin deletes a wrong record. Receipts
  (031): DPWH Personnel upload, the Auditor accepts or returns. PACC reads receipt records but not material itemization.
- **What it does:**
  - **Totals:** approved budget, contract amount (with variation orders), disbursed, remaining balance, and an
    overall utilization bar.
  - **Project table:** one row per project, with filters by municipality, office and status, and sorting
    (including "paid ahead of work" and "Liquidated %"). The **Liquidated** column (031) shows the % of
    disbursements + expenses backed by accepted receipts and the amount (unliquidated on hover); the total row
    shows the portfolio's %.
  - **Project Finance tab:** summary cards, a utilization breakdown, physical vs financial progress, the list of
    records, and the form to add a variation order, obligation, disbursement or expense.
    - A record can be tied to a construction phase; the tab shows the totals per phase.
    - The API refuses records that break the rules, for example disbursements above the contract amount, or
      variation orders above 10 % of the original contract.
  - **Finance liquidation (031)**, where the contract amount went, shown by receipts:
    - **Liquidation card:** revised contract amount, disbursed, other expenses, the amount to liquidate
      (disbursed + expenses), liquidated (accepted receipts only, capped per record), unliquidated (never below 0),
      the % liquidated with a bar, an "Over-liquidated by ₱X" note, and the counts of accepted, awaiting-review
      (Submitted) and returned receipts.
    - **Per record:** each disbursement and expense shows its status (Unliquidated, Partly liquidated or
      Liquidated, with the % and amount and any over-liquidation) and a **Receipts (n)** toggle ("· n awaiting
      review" when some wait). Obligations and variation orders show "Not needed" (their papers go in Documents).
    - **Receipts list:** status chip (Submitted, Accepted, Returned with the Auditor's reason), amount, receipt
      date, description, an inline receipt-image preview (or a PDF link), and an "Open" link (signed, one hour).
      Itemized lines show the phase, planned material, purchased quantity, unit price and line total next to the
      image and review controls. DPWH Personnel must identify whether each receipt includes phase materials; if yes,
      at least one planned-material line is required. Other purchase/expense receipts can be marked as non-material.
      A difference from the receipt amount is flagged for review, not rejected or
      auto-accepted. Itemization is staff-only and is not included in the public liquidation response.
    - **Upload receipt** (DPWH Personnel): file (PDF, JPEG, PNG or WebP, at most 15 MB), amount (more than 0),
      receipt date (not in the future), whether it includes phase materials, and an optional description (at most
      500 characters). If it includes materials, one or more item lines are required and link purchases to existing
      phase plans; they do not increment installed/used quantities. Other receipts can be marked as non-material. The reminder
      says "Before uploading, cover personal information such as names of private persons, TIN and home addresses.
      Accepted receipts are shown to the public." The API checks fields and file bytes; a new receipt is Submitted.
    - **Accept / Return** (the Auditor only, `permissions.can_review_receipts`) on Submitted receipts. Accepting
      asks for confirmation (an accepted receipt counts as liquidated, is public and can no longer change). Return
      asks for a reason of 5–500 characters. A returned receipt stays as history; the uploader uploads a new one.
    - **Delete** a receipt (the API's `can_delete`): its uploader while not accepted, the Admin any not accepted.
      Accepted receipts are never deleted on their own; deleting the financial record removes them.
    - Finance is not locked by completion verification.
- **Touches:**
  - Pages: `pages/dpwh/FinancePage.jsx`, `project/FinanceTab.jsx`; components `components/finance/Liquidation.jsx`,
    `components/finance/UploadReceiptModal.jsx`; helpers `lib/liquidation.js`.
  - API: `GET /finance/overview`, `GET/POST /projects/:id/finance`, `DELETE /projects/:id/finance/:recordId`;
    `POST /projects/:id/finance/:recordId/receipts`, `POST /finance/receipts/:receiptId/accept`,
    `POST /finance/receipts/:receiptId/return`, `DELETE /finance/receipts/:receiptId` (031).
  - Data: `financial_records`, `v_project_summary`, `finance_receipts`, `finance_receipt_items`,
    `phase_materials`, bucket `finance-receipts`.

### 360° images (project tab)
- **In the UI:** project tab "360° images".
- **Why:** Objective 2 — field evidence of the real site condition, with checks that the photo is genuine.
- **Who:**
  - All staff view.
  - Personnel upload, caption and mark a photo as final (027: not the Admin).
  - Admin deletes.
- **What it does:**
  - **Upload:** JPEG, PNG or WebP, up to 30 MB, with an inspection date. The server:
    - checks the file's first bytes and refuses anything that is not really a JPEG, PNG or WebP image, whatever
      type the browser claims; a damaged or incomplete file is refused with a message (400);
    - reads the GPS location and capture time stored in the file;
    - uses coordinates or a capture time typed by the uploader only when the file has none, and records that
      they were typed (the project then gets a Yellow `GPS_MANUAL` or `IMAGE_DATE_MANUAL` reason);
    - measures the distance from the project site;
    - refuses a capture time in the future;
    - warns when the photo is far from the site or its date;
    - compares the file's fingerprint (SHA-256) with every other photo to detect an identical copy (Red
      `IMAGE_REUSED`);
    - computes a perceptual hash (dHash) to detect a re-saved or re-compressed copy of an earlier photo from
      another project or an earlier inspection (Yellow `IMAGE_NEAR_DUPLICATE`; only the later copy is flagged);
    - stores a smaller copy if the file is large.
  - **Limits:** each person can make at most 20 file-carrying requests per 10 minutes (360° photo and document
    uploads, profile photos, flag reviews, and creating or editing audit findings).
  - **Public at once:** a photo uploaded by DPWH personnel or the project's contractor appears on the public portal right away. Nobody
    approves or hides photos (migration 022); an Admin can delete a wrong upload.
  - **Final photo:** a photo marked **final** (as-built) is one of the requirements for a project to count as completed.
  - **Locked when verified (030):** once the completion is verified, upload, "Mark as final" and delete are hidden
    and the tab shows the lock message (the API refuses them with 409).
  - **Offline:** with no connection, a photo is kept on the device (IndexedDB). The top bar shows waiting uploads
    (Personnel and contractors, the accounts that upload photos), and they are sent automatically when the connection returns. Each photo is listed and sent
    only for the account that queued it; another account signed in on the same browser never sends it.
- **Touches:**
  - Pages and components: `project/ImagesTab.jsx`, `components/common/OfflineUploads.jsx`, `lib/offlineUploads.js`.
  - API: `GET/POST /projects/:id/images`, `PATCH /projects/:id/images/:imageId`,
    `DELETE /projects/:id/images/:imageId`. Photos are public as soon as they are uploaded (no approval route).
  - Data: `site_images`, bucket `panoramas`.

### Documents (project tab)
- **In the UI:** project tab "Documents".
- **Why:** keeps supporting papers (contract, program of work, reports, variation orders, payment documents,
  as-built plans) with the project.
- **Who:** all staff view and download. Personnel upload (027: not the Admin). The uploader or an Admin deletes.
- **What it does:** upload PDF, image, Word or Excel files up to 25 MB, with a title, type, date and optional
  phase. Download through an expiring link.
- **Touches:** `project/DocumentsTab.jsx`; `GET/POST /projects/:id/documents`,
  `DELETE /projects/:id/documents/:documentId`; `project_documents`, bucket `project-documents`.

### Project Map (staff)
- **In the UI:** "Project Map" (`/app/map`).
- **Why:** Objective 5 on a map — see at a glance where the problem projects are.
- **Who:** all staff.
- **What it does:** an OpenStreetMap map with pins coloured by **flag** (Green, Yellow, Red, or grey when not yet
  evaluated). Filters: municipality, barangay, office, contractor, status and flag. Clicking a pin opens a side
  panel with the latest 360° photo, the project details, its progress and the flag reasons.
- **Touches:** `pages/shared/MapPage.jsx`, `components/map/ProjectMap.jsx`, `ProjectPanel.jsx`;
  `GET /map/projects`, `GET /map/projects/:id`; `v_project_summary`, `site_images`.

### Flags & Audit
- **In the UI:** "Flags & Audit" (`/app/audit`), with two tabs: "Flag review queue" and "Audit findings". Each
  project also has a "Flag & audit" tab.
- **Why:** Objective 5 — the system flags delays and possible discrepancies automatically. An auditor then
  confirms or corrects each flag, with reasons and evidence.
- **Who:** all staff view. Auditor and Admin review flags and record findings. Admin can re-check every project.
  Personnel see the page read-only ("Flagged projects").
- **What it does:**
  - **Automatic flags:** every project is evaluated after each change and once a day. The result is Green, Yellow
    or Red, with the reasons found: schedule, photos, payments and completion requirements (see
    [workflows → flag raising](workflows.md#flag-raising-and-audit-resolution)).
  - **Flag review queue:** counters (Red, Yellow, Green, awaiting review), filters by flag, review status and
    municipality, worst projects first.
  - **Review:** confirm the flag, or override it with another colour. A reason is always required. An override
    also needs an evidence file (PDF or photo). The auditor's decision is sticky: editing the project can never
    lower a reviewed flag. If the automatic flag changes later, the flag becomes the worse of the new automatic
    flag and the auditor's decision, and goes back to "pending" for another review.
  - **Audit findings:** severity, description, recommendation and due date, and an optional assignment of the
    corrective action to a DPWH personnel account. The assigned person reports progress on their dashboard; the
    auditor closes the finding.
  - **Project "Flag & audit" tab:** the current flag and why, the completion verification card (below), the
    decision history, the findings, and the project's audit report (PDF).
- **Touches:**
  - Pages and components: `pages/auditor/AuditPage.jsx`, `project/FlagsTab.jsx`,
    `components/audit/ReviewFlagModal.jsx`, `FindingModal.jsx`, `CorrectiveActionModal.jsx`.
  - API: `GET /flags`, `POST /flags/recheck`, `GET /projects/:id/flags`, `POST /projects/:id/flags/review`,
    `GET /findings`, `GET/POST /projects/:id/findings`, `PATCH /findings/:findingId`, `…/action`, `…/public`,
    `GET /findings/assigned`, `GET /audit/assignees`.
  - Data: `projects` (flag columns), `flag_history`, `flag_reviews`, `audit_findings`, `system_settings`, bucket
    `audit-evidence`.

### Completion verification
- **In the UI:** the "Completion verification" card on the project's "Flag & audit" tab and on the PACC
  investigation page (030).
- **Why:** a finished project should not read 100 % until someone independent has seen it. A Completed project
  stays at 99 % ("Completed – awaiting verification") until both the Auditor and PACC verify it.
- **Who:** the Auditor decides on the Flag & audit tab; PACC decides on its investigation page. DPWH Personnel, the
  Admin and the project's contractor see the card read only. The public sees only the status label.
- **What it does:**
  - Shows both sides' current decision (Verified, Not yet with its reason, or No decision yet), who and when, and
    the full history, newest first. PACC decisions always read "PACC" (no member is named). A decision made before
    the project last became Completed is greyed out: it no longer counts.
  - **Verify completion** asks for confirmation. **Not yet** asks for a reason (5–500 characters, with a counter).
    Either side can decide first; a side that already verified cannot verify again (it can still record Not yet).
  - PACC cannot verify while the project has an open PACC case: the button is disabled with "Close the PACC case
    before verifying completion."; Not yet stays allowed.
  - When both have verified, the project becomes 100 %, "Completed – verified", and its progress, phase plan and
    360° photos are locked. If a PACC case is open at that moment, the decision is recorded and the server's
    message is shown: "Recorded. The project becomes verified once its PACC case is closed." Staff and PACC see
    that the project waits for the PACC case. The project's contractor never learns that a case is open: its card
    says "Both sides verified; the verification is being finalised.", and the API strips every PACC-case field
    from its `GET /projects/:id/completion-verification` answer (`stateForViewer`).
  - Before the project is Completed the card says that verification opens once it is.
- **Touches:** `components/progress/CompletionVerificationCard.jsx`, `lib/progress.js` (`verificationCard`),
  `project/FlagsTab.jsx`, `pages/pacc/PaccProjectPage.jsx`; `GET/POST /projects/:id/completion-verification`,
  `POST /pacc/projects/:id/completion-verification`, `GET /pacc/projects/:id` (`completion_verification`);
  `completion_verifications`, `projects.completed_at`, `projects.completion_verified_at`.

### Reports
- **In the UI:** "Reports" (`/app/reports`): one card per PDF (flagged projects with flag/municipality/contractor/status filters, financial report with municipality/implementing office/contractor/status filters, one project's audit report) and a line saying every report ends with a Prepared by / Checked by / Approved by block. There are no Excel or CSV buttons.
- **Why:** auditors and offices need documents they can file, print, sign and share.
- **Who:** all staff (Admin, DPWH Personnel, Auditor). Not PACC, not contractors.
- **What it does:** three visual PDF downloads (Excel and CSV were removed on 28 Nov 2026):
  1. **Flagged projects report:** Yellow and Red projects by default (`flag=all` or one colour), with the project
     filters. Summary cards (listed, Red, Yellow, Green, awaiting review), a donut of the flags, the flags per
     municipality (stacked bars), the table with coloured flag badges and the portal status label ("Completed –
     awaiting verification" / "Completed – verified"), then each project's reasons, latest auditor decision, what the
     public portal shows (the reviewed flag or "Under review") and findings.
  2. **Financial report** (landscape): the same rows and totals as `GET /finance/overview`, with the project
     filters. Summary cards (contract, revised contract, disbursed, expenses, liquidated, unliquidated, % liquidated),
     a grouped bar chart of the top 8 projects by revised contract amount (revised contract vs disbursed + expenses vs
     liquidated), and a table per project (contract, revised, obligated, disbursed, expenses, liquidated,
     unliquidated, % liquidated) with a totals row.
  3. **One project's audit report:** summary cards, project facts with the completion label (99 % until verified),
     phase progress bars (actual vs planned as of today), finance and liquidation (the figures of
     `GET /projects/:id/finance`) with a bar chart, the bidding award (round, ABC, bids, winner, awarded by), the flag
     (current, automatic, review, what the portal shows) and its reasons, auditor decisions, findings, completion
     verifications (Auditor and PACC decisions and history; PACC is never named) and the flag history.

  Every PDF has the InfraWatch PH letterhead, a running header and page numbers, and ends with a signature block
  that is never split across pages: **Prepared by** (the person who downloads it: full name, position, or the role
  when no position is set, and the date and time in Asia/Manila), **Checked by** and **Approved by** (name and title
  set by the Admin in System Settings). An empty name or title prints a blank line so it can be filled in by hand.
  Charts are pdfkit vector shapes in the portal's colours; their geometry (`services/pdfCharts.js`) never divides by
  zero, and long names are cut with "…". Each person can download at most 30 reports per 10 minutes.
- **Touches:**
  - Pages: `pages/auditor/ReportsPage.jsx`.
  - API: `GET /reports/flagged.pdf`, `/reports/financial.pdf`, `/reports/projects/:id/audit.pdf`;
    `GET /settings/report-signatories` (staff).
  - Server code: `controllers/reportsController.js`, `services/report.js`, `pdfLayout.js`, `pdfCharts.js`;
    loaders reused from `financeController.js` (`loadFinanceOverview`, `loadReceipts`), `biddingController.js`
    (`loadBidding`) and `completionController.js` (`loadVerifications`).
  - Data: `v_project_summary`, `audit_findings`, `flag_reviews`, `flag_history`, `project_phases`,
    `financial_records`, `finance_receipts`, `bidding_rounds`, `bids`, `completion_verifications`,
    `system_settings` (`report_signatories`).

### Contractors
- **In the UI:** "Contractors" (`/app/contractors`).
- **Why:** Objective 1 — a list of contractors with their PCAB licence and the projects they hold.
- **Who:** all staff view. Personnel and Admin add, edit, suspend and reactivate. Admin deletes.
- **What it does:**
  - **List:** licence, contact details, number of projects and total contract amount. Expand a row to see the
    contractor's projects.
  - **Good standing** (checklist #12, `GET /contractors` and `GET /contractors/:id` send `standing`): a contractor is
    in **good standing** when it has at least one rated project, every rated project is Green and none of its projects has an open PACC case. Its row is highlighted (green left edge and tint) and carries a
    "Good standing" badge. Otherwise the badge reads "Under watch" (a Yellow project, no Red and no case), "Red
    record" (a Red project, or a project under investigation / case filed) or "No record yet" (no rated project;
    a project never evaluated is not counted). The badge follows the projects as they are now: once the project is
    Green again and the case is closed, it comes back. The tooltip, and the expanded row, give the reasons
    ("2 projects flagged Red.", "1 project under a PACC case."). Filter chips above the list (All, Good standing,
    Under watch, Red record, No record yet, each with its count). If the standing cannot be read, the list still
    loads without the badges.
  - **Where else the badge shows:** next to each bidder in the Bidding tab and on the PACC project view (from
    `GET /projects/:id/bidding`, `bids[].contractor_standing`), next to the contractor in the public project
    drawer (`GET /public/projects/:id`, `contractor_standing`) and on the contractor's own dashboard.
  - **What each viewer is judged on** (`services/contractorStanding.js`), so a badge never reveals a confidential
    PACC investigation: staff and PACC see the current flags and every open PACC case; the public portal sees only the reviewed
    public flags and the cases PACC made public. Outside
    the staff view the reasons never claim "no open PACC case".
  - **Actions column:** Edit, Delete. A contractor used by a project cannot be deleted; edit it and untick
    "Active" instead (there is no separate Suspend button any more).
  - **Effect of "Active" off:** an inactive contractor is no longer offered in the project form. Only the form
    hides it; the API does not block it.
- **Touches:** `pages/dpwh/ContractorsPage.jsx`, `components/common/RowActions.jsx`,
  `components/contractors/StandingBadge.jsx`, `lib/standing.js`, `services/contractorStanding.js`;
  `GET/POST /contractors`, `GET/PATCH/DELETE /contractors/:id`, `GET /contractors/me/standing`; `contractors`,
  `v_project_summary`, `v_public_projects`, `projects`.

### Offices & Agencies
- **In the UI:** "Offices & Agencies" (`/app/agencies`).
- **Why:** every project has an implementing office, and every staff member belongs to one.
- **Who:** all staff view. Only the Admin adds, edits or deletes.
- **What it does:** lists the offices with code, type (District Engineering Office, Field Office, Other) and
  address. An office used by a project or a user account cannot be deleted. The page has no Suspend button
  any more; an office already marked inactive still shows "Inactive" and is not offered for new projects.
- **Touches:** `pages/dpwh/AgenciesPage.jsx`; `GET /reference`, `POST /agencies`, `PATCH/DELETE /agencies/:id`;
  `agencies`.

### User Management
- **In the UI:** "User Management" (`/app/users`). The sidebar badge shows the number of waiting access requests.
- **Why:** only approved people may work on the records.
- **Who:** Admin only.
- **What it does:**
  - **Requests:** review the applicant's name, email, requested role, office, position and submitted private ID
    image before approval or rejection. The Admin can run PaddleOCR locally in the browser to compare the ID text
    with the applicant's name. The OCR result is advisory and not saved; inspect the image because a name match
    cannot prove that an ID is authentic. Approval requires a stored ID and a name match in production. A
    development build offers a logged manual override. PACC applications can only be approved as PACC.
  - **Accounts:** create an account directly, or edit its name, role, office and position. The role list has
    the staff roles and PACC (contractor accounts were removed in 034). Admins can list and manage PACC account
    profiles and access here; PACC's operational activity log is not shown to Admins.
  - **Suspend:** with a reason; it blocks sign-in and every API call. Lift the suspension later.
  - **Delete:** only accounts with no records in the system.
  - **Find accounts:** search, and filter by role (PACC and legacy Contractor included), status and approval.
  - **PACC account boundary:** PACC accounts appear in the account list and can be managed by an Admin. PACC members
    can also manage one another from [PACC Members](#pacc-members). The PACC operational activity log remains
    readable only by PACC; Admin account-management actions are recorded in the separate staff Activity Logs.
  - **Identity verification:** DPWH Personnel, Auditor and PACC registration requires a government ID image.
    Images are stored in the private `identity-verifications` bucket, with short-lived links shown only to Admins
    reviewing pending applications. Registration fixes DPWH applicants to Engineer and limits their office list to
    DPWH District Engineering and Field Offices; Auditor is fixed to Commission on Audit / Auditor; PACC is fixed
    to National Government Offices / Investigator. PaddleOCR.js browser inference uses the uploaded image in memory; only Paddle's model/runtime assets
    are downloaded from its host.
- **Touches:** `pages/admin/UsersPage.jsx`; `GET/POST /users`, `PATCH/DELETE /users/:userId`,
  `POST /users/:userId/approve|reject|suspend|unsuspend`; `profiles`, Supabase Auth users.

### Activity Logs
- **In the UI:** "Activity Logs" (`/app/activity`).
- **Why:** accountability — a permanent record of who changed what, and when.
- **Who:** Admin and Auditor.
- **What it does:** lists every logged action, newest first, including the automatic daily flag check, logged as
  "System". You can search by summary or person, and filter by area, role and date range. Nobody can edit or
  delete an entry: the database refuses it. PACC actions are never written here; they go to the
  [PACC activity log](#pacc-activity-log), which only PACC can read.
- **Touches:** `pages/admin/ActivityLogPage.jsx`; `GET /activity`; `activity_logs` (written by
  `server/src/services/activityLog.js` from every change endpoint).

### System Settings
- **In the UI:** "System Settings" (`/app/settings`), page title "Automatic flag rules".
- **Why:** the flag thresholds must be adjustable without changing code.
- **Who:** Admin.
- **What it does:** edit the thresholds:
  - slippage for Yellow and Red;
  - maximum photo age;
  - GPS distance for Yellow and Red;
  - payment-ahead gap for Yellow and Red;
  - late-completion tolerance;
  - photo date tolerance.

  Saving re-checks every project at once and reports how many flags changed.

  **Report signatories:** a separate card below the flag rules (Checked by and Approved by, each with a name and title; shows when and by whom it was last changed and the server's validation messages). The name and title of **Checked by** and **Approved by** printed on every PDF report
  (each at most 120 characters; either may be left empty to be filled in by hand). Saving is logged
  (`settings.report_signatories`). Stored in `system_settings` under the key `report_signatories` as
  `{ checked_by: { name, title }, approved_by: { name, title } }` (saved with an upsert; no migration: until the
  first save the API answers empty names and titles).
- **Touches:** `pages/admin/SettingsPage.jsx`, `lib/reportSignatories.js`; `GET/PUT /settings/flag-rules`, `GET/PUT /settings/report-signatories`;
  `system_settings`, then every project's flag (flag rules only).

### My account
- **In the UI:** account menu (top right) → "My account" (`/app/account`).
- **Why:** people keep their own details current.
- **Who:** all staff.
- **What it does:** change the profile photo, full name and position, and the password (the current password is
  asked for first). The email can only be changed by an admin.
- **Touches:** `pages/shared/AccountPage.jsx`; `GET/PATCH /me`, `POST/DELETE /me/avatar`, Supabase Auth;
  `profiles`, bucket `avatars`.

### Background jobs
- **Daily flag check:** runs inside the API at 01:15 Asia/Manila time (`DAILY_FLAG_CHECK_CRON`) and once at
  start-up. It re-evaluates every project, so delays show up even when nobody submits anything. It can also be
  run by hand with `npm run flags:recheck`. Code: `server/src/jobs/dailyFlagCheck.js`.
- **Photo hash backfill (one-off):** `node --env-file=.env scripts/backfill-phash.mjs` (from `server/`) computes
  the perceptual hash of photos uploaded before migration 020. Photos without a hash are skipped by the
  near-duplicate check until it has run. Code: `server/scripts/backfill-phash.mjs`.

---

## PACC portal

The PACC (Presidential Anti-Corruption Commission) portal receives projects with serious problems and anonymous
citizen reports, and records PACC's cases. The name is kept as the course instructor recommended; the real PACC was
abolished in 2022, so this is a modelled role.

- **Who:** active, approved `pacc` accounts only. They sign in on the normal sign-in page and land on the dashboard (`/pacc`).
  Opening `/app` sends them to `/pacc`, and staff opening `/pacc` are sent to `/app`.
- **What PACC can read:** citizen reports and their proof, cases, case documents and the PACC activity log — and
  nobody else can, not the Admin, Auditors or DPWH Personnel, not even directly through Supabase with their own
  login (RLS `is_pacc()` plus `requireRole('pacc')` on `/api/pacc`). PACC can also read the project records it needs
  to investigate (as an Auditor can) but cannot change any DPWH data.
- **First account:** created once with `server/scripts/bootstrap-pacc.mjs` (see the root README). After that PACC
  adds its own members.

### PACC dashboard
- **In the UI:** "Dashboard" (`/pacc`, the PACC home page).
- **What it does:** System Red, inbox, open cases and open citizen reports (with how many came in the last 7 days);
  every project by its **system flag** (the flag the system computed, before any Auditor review); the latest **flag
  alerts**; and the inbox projects that need attention first.
- **Touches:** `pages/pacc/PaccDashboardPage.jsx`; `GET /pacc/dashboard`.

### Flag alerts
- **In the UI:** "Flag alerts" (`/pacc/alerts`).
- **What it does:** each time a project's **system flag became Yellow or Red** (from the automatic flag history),
  newest first, with the flag before, the reasons and the project's case. Filter: Yellow and Red, Red only, Yellow only.
- **Touches:** `pages/pacc/PaccAlertsPage.jsx`, `components/pacc/FlagAlertList.jsx`; `GET /pacc/alerts`; `flag_history`.

### PACC inbox
- **In the UI:** "Inbox" (`/pacc/inbox`).
- **What it does:** lists the projects **referred** to PACC, with the reason: **System Red (automatic)** — the
  system flag is Red, sent at once **without waiting for the Auditor**; **Auditor-confirmed Red**; **Citizen reports
  (10+)**; or **Open case**. Each row shows the system flag, the reviewed flag, the open report count, the last
  report date (a date, never a time) and the case status. Computed live. A row opens the investigation page.
- **Touches:** `pages/pacc/PaccInboxPage.jsx`; `GET /pacc/inbox`; `citizen_reports`, `pacc_cases`, `projects`.

### Projects, citizen reports and map (PACC)
- **Projects** (`/pacc/projects`): every project with its system flag, reviewed flag, status, done / plan, paid, open
  reports and case; filters for search, system flag, municipality, status and open case. `GET /pacc/projects`.
- **Citizen reports** (`/pacc/reports`): every report, newest first, with status, outcome, category, photo count,
  project and case; filters for status and category. Still anonymous. `GET /pacc/reports`.
- **Project map** (`/pacc/map`): the staff map, coloured by the system flag; a marker opens the PACC project page.
  `GET /map/projects` (staff and PACC).

### Investigation page
- **In the UI:** a project from the inbox (`/pacc/projects/:id`).
- **What it does:** project facts, the flag and its reasons, auditor decisions and findings, the citizen
  reports with their proof photos (expiring signed links), and, read-only, the bidding of the contract (032: every
  round with its ranked bids, eligibility and the award; no buttons), the construction phases, the 50 most
  recent progress reports (what changed in each phase, the note and that phase's photos, which open in a new tab), each phase's
  points done, the financial records with a summary, the liquidation and receipts (031: the liquidation summary
  and every receipt of each disbursement and expense, in any status, with the uploader, the review note and an
  "Open" link in a new tab; no accept, return or delete), the 360° photos (each opens full size in a new
  tab) and the supporting documents. Opening it marks new reports "Under review". The
  [Completion verification](#completion-verification) card lets PACC verify a Completed project or record
  "Not yet" (verify is disabled while a PACC case is open). PACC can
  close one report, or all open reports of the project, with an outcome (valid, invalid, duplicate), and open a
  case on the project, attaching open reports to it.
- **Touches:** `pages/pacc/PaccProjectPage.jsx`, `components/pacc/OpenCaseModal.jsx`, `components/pacc/ProjectRecords.jsx`; `GET /pacc/projects/:id`,
  `POST /pacc/reports/:reportId/close`, `POST /pacc/projects/:id/reports/close-all`, `POST /pacc/projects/:id/cases`,
  `POST /pacc/projects/:id/completion-verification`;
  buckets `citizen-reports`, `panoramas`, `project-documents`, `progress-photos` and `finance-receipts` (signed links).

### Cases
- **In the UI:** "Cases" (`/pacc/cases`) and a case page (`/pacc/cases/:caseId`).
- **What it does:**
  - A case belongs to one project; a project has at most one case that is not closed. It records the
    **respondents** (a contractor from the contractor list and/or officials named as free text; the case keeps the
    contractor's name, so it still shows, marked "removed from contractor list", if an Admin later deletes the
    contractor; migration 026), the **charges**,
    the **status**, **notes** (append-only) and **documents** (PDF, JPEG, PNG or WebP, in the private
    `pacc-case-documents` bucket).
  - **Status:** Under investigation → Case filed → Resolved or Dismissed; Under investigation → Dismissed. Closing
    is final (open a new case instead). Closing a case closes its attached reports in the same database
    transaction (migration 025).
  - **Show status to public** (off by default): while on, and the case is Under investigation or Case filed, the
    public project drawer shows "Under PACC investigation" or "Case filed" (`projects.pacc_public_status`, kept by a
    database trigger). Nothing else about the case is public.
  - **DPWH staff always see the status:** Admin, Personnel and Auditor see "Under PACC investigation" or "Case
    filed" on the staff project page and list while the case is open, whatever the switch says
    (`v_project_summary.pacc_case_status`, migration 027; stored in `project_pacc_status` since 029). The switch controls only the public portal; the case page says so.
- **Touches:** `pages/pacc/PaccCasesPage.jsx`, `PaccCasePage.jsx`; `GET /pacc/cases`, `GET/PATCH /pacc/cases/:caseId`,
  `POST /pacc/cases/:caseId/notes`, `POST /pacc/cases/:caseId/documents`; `pacc_cases`, `pacc_case_notes`,
  `pacc_case_documents`, `projects.pacc_public_status`.

### PACC Members
- **In the UI:** "Members" (`/pacc/members`).
- **Why:** PACC members can administer their own accounts, while the System Administrator can also manage PACC
  account access from User Management.
- **What it does:** any PACC member can add another member (email, name, position and a temporary password), suspend
  one with a reason, lift a suspension, or remove a member with no case records. Nobody can act on their own
  account, and the last active PACC account cannot be suspended or removed. Admins can manage PACC account profiles
  and access in User Management, but cannot read the PACC activity log or PACC case contents.
- **Touches:** `pages/pacc/PaccMembersPage.jsx`; `GET/POST /pacc/members`,
  `POST /pacc/members/:userId/suspend|unsuspend`, `DELETE /pacc/members/:userId`; `profiles`, Supabase Auth users.

### PACC activity log
- **In the UI:** "Activity log" (`/pacc/activity`).
- **What it does:** every PACC action (reports closed, cases opened and changed, notes, documents, members), newest
  first, with a search box and a date range. Append-only, and readable only by PACC; it is separate from the staff Activity Logs.
- **Touches:** `pages/pacc/PaccActivityPage.jsx`; `GET /pacc/activity`; `pacc_activity`.

### My account (PACC)
- **In the UI:** "My account" (`/pacc/account`): the same page as the staff one.

---

## Not yet implemented

These pieces exist in the code but are unfinished, unused or out of date. They are listed so nobody mistakes
them for working features.

| What | State |
|---|---|
| **Publishing audit findings to the public** | Auditors and Admins can switch a finding to "Shown to public" (Flag & audit tab), and the value is saved in `audit_findings.is_public`. But the public portal never shows findings: the public API does not read them, and the anonymous role has no access to `audit_findings`. The switch has no visible effect for the public |
| **Old sample-data scripts** | `server/scripts/seed-sample-project.mjs` and `remove-placeholders.mjs` refer to the virtual-tour tables and columns (`tour_links`, `view_label`) that no longer exist. They are not listed in `server/package.json` and would fail if run |
| **Status rule for "Completed" in `validationRules.js`** | `checkStatusChange()` is still in the file but no controller calls it; completion is decided by the automatic evaluation instead |
