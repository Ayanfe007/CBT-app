# CBT — Computer-Based Testing (Admin-Controlled)

A Computer-Based Testing web app built with **Next.js 14 (App Router),
TypeScript, Tailwind CSS, and Supabase PostgreSQL**, designed to run on Vercel.
Production readiness still depends on live SMTP/database verification, reviewed
migration and backup, and concurrency load tests; these are not claimed complete.

Admins configure courses, questions, assignments, and exam settings through a
server-guarded portal at a readable, configurable URL prefix. Students can create accounts through email
OTP (existing accounts can be completed through the migration flow), sign in
with a unique username, choose an academic level, and build an account-saved
course plan from all active courses at that level (no assignment prerequisite).
The plan is available across devices. A shared, view-only past-questions Drive
folder can also be linked from the dashboard when configured. On time expiry the
test auto-submits and grades.

The admin Questions page accepts pasted question text, Word `.docx`, and text-based
PDFs, with a preview before import. Scanned/image-only PDFs are not OCR'd. Admins
can also select several questions within a course and delete them together.

## Folder structure

```
cbt-app/
├── public/
│   └── sw.js                 # Service worker (app shell only; no API caching)
├── supabase/
│   ├── schema.sql            # Base PostgreSQL schema
│   └── migrations/           # Ordered, reviewed database changes
├── src/
│   ├── app/
│   │   ├── [adminSlug]/      # Dynamic, server-guarded, noindex admin portal
│   │   ├── login/ signup/    # Student sign-in and email-OTP signup
│   │   ├── dashboard/        # Saved course plan and assessment flow
│   │   ├── test/[sessionId]/ # Timed test, autosave, offline pause
│   │   ├── result/[sessionId]/# Student result and feedback
│   │   └── api/
│   │       ├── auth/         # Student/admin login, OTP, reset, verification
│   │       ├── manage/       # Management APIs; each checks DB-backed admin
│   │       ├── student/      # Account-scoped course-plan persistence
│   │       ├── test/         # start, heartbeat, answers, session, submit
│   │       └── cron/finalize # Expired-session finalizer (CRON_SECRET)
│   ├── components/
│   │   ├── admin/pages/      # Admin UI components, not public routes
│   │   └── sw-registration.tsx
│   ├── lib/
│   │   ├── auth/             # Signed sessions + DB profile verification
│   │   ├── db/               # Sessions, grading, timers, pause credit
│   │   ├── idb.ts            # IndexedDB offline persistence
│   │   ├── parser.ts         # Text → structured questions
│   │   ├── question-document.ts # DOCX/PDF question text extraction
│   │   ├── student-course-plan.ts # Course-plan validation and filtering
│   │   ├── past-questions.ts # Google Drive folder URL validation
│   │   ├── shuffle.ts        # Fisher-Yates question ordering
│   │   └── supabase/admin.ts # Server-only service-role client
├── .env.example              # Copy to .env.local and fill in real values
├── .env.local                # (gitignored) dummy values so `next build` works
├── next.config.js
├── tailwind.config.ts
├── tsconfig.json
├── package.json
└── vitest.config.ts
```

## Deliverables status

| Item | Location | Status |
|------|----------|--------|
| schema.sql + migration | `supabase/` | Done |
| Parser, document import, shuffle, auth, assessment, course-plan, Drive-link, and timer-warning unit tests | `src/lib/` | Latest local run passed 21 files / 133 tests; TypeScript and production build passed |
| Admin portal pages | `src/app/[adminSlug]/` + `src/components/admin/pages/` | Local wrong/unset-slug 404, legacy-route 404, no public HTML leak, and build verified; live admin DB auth pending |
| Admin management APIs | `src/app/api/manage/` | Implemented; DB-backed admin guard on each route |
| Student: signup, login, dashboard, tests, results, feedback | `src/app/` | Course-plan persistence and feedback repair are implemented locally; migration 012 is applied; production request verification awaits the code deploy |
| Offline pause / heartbeat / IndexedDB / service worker | `src/lib/idb.ts`, `public/sw.js` | Implemented; keep existing exam-invariant tests passing |
| Assessment options and attempt metadata | `supabase/migrations/009_assessment_options_and_attempt_config.sql`, `010_restrict_assessment_session_rpc.sql`, `011_admin_preset_question_counts.sql` | Applied to the connected Supabase project; additive and preserves existing attempts/results |
| Student course plans | `supabase/migrations/012_student_course_plans.sql`, `/api/student/course-plan` | Migration 012 applied; course IDs are checked against active courses at the chosen level |
| Result feedback | `/api/test/feedback` | Uses authenticated server-side table upsert with safe database logging; needs production verification after code deploy |
| Past-questions Drive link | `PAST_QUESTIONS_DRIVE_URL` | Dashboard card is ready; shared folder URL still needs to be configured |
| README | `README.md` | Maintained |

## 1. Local setup

### Prerequisites
- Node.js 20.16+ (or 22.3+), required by the document PDF parser
- A Supabase account (free tier)

### Install
```bash
cd cbt-app
npm install
```

### Environment
Copy the example file and fill in real values:
```bash
cp .env.example .env.local
```

| Variable | Purpose |
|----------|---------|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL; the only Supabase setting exposed to the browser |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only PostgreSQL access; never expose or prefix with `NEXT_PUBLIC_` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Nodemailer SMTP delivery for OTP messages |
| `OTP_HMAC_SECRET`, `RATE_LIMIT_HMAC_SECRET` | Separate server-side HMAC keys; each must be at least 32 characters |
| `SESSION_SECRET` | Signed profile-session cookies; generate with `openssl rand -hex 32` |
| `ADMIN_PORTAL_SLUG` | Readable server-side route prefix; defaults to `setquestions` (URL: `/setquestions/login`). Admin authentication and role checks remain mandatory. |
| `CRON_SECRET` | Protects the expired-session finalizer; generate with `openssl rand -hex 32` |
| `PAST_QUESTIONS_DRIVE_URL` | Optional shared view-only Google Drive folder URL shown on the student dashboard |

Do not commit `.env.local` or set `ADMIN_PORTAL_SLUG` with a `NEXT_PUBLIC_`
prefix. The slug is a route name, not an access credential; admin pages and APIs
still require an active DB-backed admin session.

### Database
Use the migration and production-safety instructions in §2. On the connected
production database, do not rerun either migration numbered 007 or run the
historical destructive migrations. The assessment schema was added separately
through migrations 009, 010, and 011; the additive student course-plan table is
in migration 012 and is applied to the connected production project.

### Run dev
```bash
npm run dev
```
Open http://localhost:3000. Students can sign up at `/signup` or sign in at
`/login`. The admin portal defaults to `/setquestions/login` (override the prefix
with `ADMIN_PORTAL_SLUG`) and sign-in requires an active admin profile. No
default admin is created: provision the initial `profiles.role = 'admin'` account
through the reviewed, one-time `supabase/ops/002_seed_admin_TEMPLATE.sql` after
migration 007 is applied. Generate a bcryptjs cost-12 hash locally; never put a
plaintext password or filled template in Git.

### Typecheck & tests
```bash
npx tsc --noEmit        # typecheck
npm run test            # Vitest unit tests
npm run build           # production build (must pass with no type errors)
```

## 2. Supabase setup and migration safety

Use Supabase PostgreSQL with Row Level Security; the browser never connects
directly to the database, and the app does not use Supabase Auth. Existing
deployments must not re-run the base `schema.sql` or blindly replay numbered
SQL files. Test ordered changes on a restored copy, export relevant tables,
create a fresh backup, and review rollback SQL before applying a change. The
historical `006_delete_test_data.sql` and `007_delete_test_data.sql` scripts
delete session/result data and must never be run. The historical
`008_drop_old_columns.sql` drops question option columns required by this app
and must not be run either. On the connected production database, the profile-
auth tables are present; do not rerun migration `007_profiles_auth_and_settings`.
The assessment configuration is additive and was applied separately through
`009_assessment_options_and_attempt_config.sql`; `010_restrict_assessment_session_rpc.sql`
limits the timer-start RPC to the server service role. The safe-disable script
is `supabase/ops/003_disable_profile_auth_safe_rollback.sql`; it preserves new
data and must only be used after the previous application version is restored.
It is not a schema-drop script.

### Optional: pg_cron (auto-finalize every minute)
Vercel Hobby cron is daily-only. For reliable auto-grading of students who
disconnect and never return, enable pg_cron in Supabase and uncomment the
`cron.schedule` block at the bottom of `supabase/schema.sql`, replacing
`YOUR_VERCEL_URL` and `<YOUR_CRON_SECRET>` with your deployed URL and `CRON_SECRET`.

Without pg_cron, expiry is still handled because `finalizeExpiredSessions()` runs
on dashboard loads, session loads, and admin results/live-monitor loads.

## 3. Existing Vercel project

Do not create another Vercel project. Push the repository to GitHub and update
the existing linked project. If project access or domain settings are denied,
resolve the existing project's team permissions rather than creating a new one.

1. In the existing project's **Settings → Environment Variables**, add the
   values from `.env.example` for the appropriate environments.
2. Redeploy only after configuration and local tests/build are ready.
3. The requested hostname is `graciouscbt.vercel.app`; assign it to the existing
   project in **Settings → Domains** when authorized. Do not change a different
   project or deploy a parallel app.
4. Do not apply database migrations as part of deployment. Follow the separate
   backup, preflight, review, and rollback process above.
5. Optionally configure Vercel Cron or Supabase pg_cron for
   `GET /api/cron/finalize` using `CRON_SECRET`; never put the actual secret in a
   public query, document, or client bundle.

### Verify before any production switch
- `ADMIN_PORTAL_SLUG` defaults to `setquestions`; a different configured prefix
  is accepted only when it matches exactly.
- Admin login and protected pages require active DB-backed admin-profile auth;
  knowing the route prefix alone does not grant access.
- `/admin`, `/admin/login`, and `/api/admin/*` return 404; every `/api/manage/*`
  request rejects unauthenticated/non-admin users.
- Test email OTP signup, legacy-account completion, password reset, student
  access, and feedback against a non-production database and SMTP account.
- Run exams on two clients and check timer, heartbeat, autosave, offline pause,
  auto-submit, results, and feedback before the production switch.
- Load-test at 100/300/500 concurrent students and 1,000 if feasible before
  claiming the concurrency targets are met.

## 4. Pre-exam checklist

- [ ] Signup OTP and legacy completion tested; verified self-signups appear in admin and can be assigned
- [ ] Courses created with correct `duration_minutes`, `questions_per_test`,
      `pass_mark_percent`, `max_attempts`, `max_pause_minutes`
- [ ] Questions imported from pasted text, .docx, or text-based PDF; preview
      shows valid (green) / failed (red); only valid questions saved
- [ ] Bulk-delete selected questions in a course only after verifying selection
- [ ] Courses are active and have valid numeric codes; configure optional student attempt overrides in the assignment matrix if needed
- [ ] Tested on two devices at the same time — confirm shuffles differ
- [ ] Tested auto-submit: set a 1-minute timer, let it expire, confirm result
      appears in admin as `auto_timeout`
- [ ] Confirmed the accessible final-five-minute warning appears while the timer
      continues normally and does not add extra time
- [ ] Tested offline: DevTools "Offline" mid-test → overlay appears, timer
      freezes, answering locked; back online → timer resumes, no answers lost
- [ ] Confirmed `npm run build` passes with no type errors
- [ ] `CRON_SECRET` set in Vercel and pg_cron (or Vercel Cron) configured

## 5. Key design decisions (reliability over extras)

- **Server-authoritative everything**: correct answers, credential hashes,
  question order, timer end time, pause credit, and grading live on the server.
  The client never receives `correct_option` before submission.
- **Question order only is shuffled** per session and stored so refresh/reconnect
  restores the same test. Option labels and text remain in their entered A–D order.
- **Final five-minute warning**: an accessible notice appears while an active
  timer has 1–300 seconds remaining. It is warning-only; it never extends time.
- **Offline pause**: heartbeat every 15s; a gap > 45s counts as a disconnect.
  Pause credit is computed server-side and capped at `max_pause_minutes`
  (default 20) so repeated airplane-mode toggles can't freeze the clock forever.
- **Optimistic autosave**: answers update instantly, sync in the background with
  debounce + exponential backoff, idempotent via a client sequence number, and
  persisted to IndexedDB so a refresh/crash/power cut loses nothing.
- **Final submit includes all answers** as a fallback, merged server-side by
  latest sequence number.
- **No WebSockets**: small JSON requests only; service worker caches only the
  static shell (never API data).
- **Rate-limited login** for both admin and student portals.

## 6. Verification status and acceptance checklist

Feature code is implemented locally, but a successful local build is not proof
of production readiness. Live SMTP/database integration, production migration,
secret-route deployment, and concurrency/load targets remain to be verified.

- [ ] Signup OTP, legacy-account completion, and password reset work end-to-end.
- [ ] Students can choose a level and see active courses at that level; username uniqueness is
      case-insensitive after trimming.
- [ ] Student management reads profiles; activation updates both profile and
      legacy identity row, while approved hard deletion cascades as documented.
- [ ] Course duration applies to new sessions; active sessions keep their saved
      server-side end time.
- [ ] Question order varies by session; options A–D retain their entered order.
- [ ] Refresh/reconnect restores the session, saved answers, and remaining time.
- [ ] Offline pause credit is bounded; autosave, heartbeat, abandon, and
      auto-submit are verified with real clients.
- [ ] Results, CSV export, student-owned feedback, and admin feedback review are
      tested (admin feedback review is not implemented yet).
- [ ] Correct answers are never returned to the test client before submission.
- [ ] Secret admin routing passes the 404, no-slug-leak, and DB-backed-auth tests.
- [ ] Load tests at 100/300/500 concurrent students and 1,000 if feasible meet
      the agreed request budget; do not claim this until measured.
- [ ] `npm run test` and `npm run build` pass after the latest change.
