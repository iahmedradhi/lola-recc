# RECC — Recurring Expense & Payment Control Center

Central finance-operations app for the Lola group: every recurring expense, subscription and contract across all entities, with payment schedules, invoice tracking, payment preparation and approval, confirmations, documents, reports and a full audit trail.

RECC **prepares and tracks** payments. Bank transfers, card payments and cheques are still executed through the banks. There is no bank, payment-gateway or accounting-software integration in this version (the code is modular so one can be added later).

## Stack (runs entirely on free tiers)

| Layer | Technology |
|---|---|
| Frontend | Next.js 15 (static export), React 19, TypeScript, Tailwind CSS, shadcn-style components, Recharts |
| Auth | Firebase Authentication (Google + email/password) |
| Database | Cloud Firestore (Spark/free plan) |
| Files | Stored in Firestore as chunks (≤ 5 MB per file), or as links to Drive/OneDrive |
| Hosting | GitHub Pages, deployed by GitHub Actions on every push to `main` |

> Why no Cloud Storage / Cloud Functions / Vercel? Firebase Storage and Functions require the paid Blaze plan, and Vercel's free Hobby plan is non-commercial only. The app is built to need neither. All business rules (roles, entity restrictions, approvals, append-only audit log) are enforced by `firestore.rules`.

## Modules

1. **Dashboard** — 10 KPIs, 7+ charts, upcoming payments with quick actions, alerts; filters by entity, month, date range, currency, category, method, status. All figures come from live records.
2. **Expense Register** — master list with ID (`RECC-0001`…), full recurrence, financial and payment details; add, edit, duplicate, pause, cancel, archive, search, sort, filter, Excel export and Excel import. Each expense has a profile page (details, payment history, documents, activity).
3. **Payment Center** — Bank transfers, Cheques, Automatic card deductions, Card & cash, Awaiting confirmation, Awaiting invoices, Overdue, Completed. Bulk approve / mark sent, printable payment instructions, Excel export.
4. **Payment Calendar** — month grid and list view, colour-coded by status.
5. **Vendors**, 6. **Payment Accounts**, 7. **Entities**, 8. **Documents**
9. **Reports & Analytics** — commitments, payment history, monthly summary by entity, variable-expense variance, renewals, aging, vendor spend; Excel export and print.
10. **User Management** — invitations, roles, per-entity access.
11. **Activity Log** — append-only audit trail.
12. **Settings** — base currency and FX rates, thresholds, categories, departments, cost centers, backup.

### Payment workflow

`Awaiting invoice → Pending → Prepared → Approved* → Awaiting confirmation → Paid → Reconciled`

\*Approval applies to bank transfers and cheques and can only be given by a Finance manager or Administrator (enforced server-side). Automatic card deductions go `Scheduled → Paid (confirm deduction) → Reconciled`.

Payment obligations are generated automatically from each expense's **next payment date** and **payment frequency**, up to *N* months ahead (Settings). Billing and payment frequency are independent. Variable expenses keep expected, minimum and maximum amounts separate from actual invoice and paid amounts, and are flagged when the latest actual exceeds the threshold.

### Roles

| Role | Can |
|---|---|
| Administrator | Everything, including users and settings |
| Finance manager | All finance work, approve payments, manage entities and accounts |
| Accountant | Create/edit expenses and vendors, record invoices, prepare and confirm payments, upload documents |
| Viewer | Read-only |

Any user can be limited to specific entities. The restriction is enforced in Firestore rules.

## First-time setup

1. **Firebase project** (done: `lola-recc`)
   - Firestore Database created in production mode.
   - Authentication → Sign-in method: enable **Google** and **Email/Password**.
   - Authentication → Settings → **Authorized domains**: add `iahmedradhi.github.io`.
   - Firestore → **Rules**: paste the contents of [`firestore.rules`](firestore.rules) and click **Publish**.
2. **GitHub Pages**: repo → Settings → Pages → Source: **GitHub Actions**.
3. Push to `main`. The workflow builds and deploys to `https://iahmedradhi.github.io/lola-recc/`.
4. Open the site and sign in. The **first** person to sign in is offered *Set up as administrator*. This creates the admin account, default settings, and the Lola entities:
   Lola Online Services W.L.L (BH), Lola Cake W.L.L (BH), Lola Elkaik for Trading (KSA), Lola Cake for Trading (QA), Lola Kuwait (KW), Lola Commercial & Electronic Services (UAE).
5. Invite colleagues under **User Management**. They sign in with the invited email.

## Local development

```bash
cp .env.example .env.local   # fill in the Firebase web config
npm install
npm run dev                  # http://localhost:3000
npm run build                # static site in ./out
```

Environments: set `NEXT_PUBLIC_APP_ENV` to `development`, `staging` or `production`. For a separate staging database, create a second Firebase project and set the `FIREBASE_*` repository variables (Settings → Secrets and variables → Actions → Variables) on a staging fork/branch. The workflow uses those variables when present.

Optional local emulators: `firebase emulators:start --only auth,firestore` with `NEXT_PUBLIC_USE_EMULATORS=true`.

## Security notes

- The Firebase web config in the workflow is **not a secret**; it only identifies the project. Access is controlled by `firestore.rules`.
- Never commit service-account keys or `.env.local` (both are git-ignored).
- Store only masked account numbers for company cards (last 4 digits).

## Free-tier limits (Firestore Spark)

1 GiB stored, 50k reads / 20k writes / 20k deletes per day. That's ample for a finance team. Documents count toward the 1 GiB; use links for large files.

## Project structure

```
src/
  app/                 one folder per module (static routes, query-string IDs)
  components/          AppShell, PaymentDrawer, shared forms, charts, UI kit
  lib/
    types.ts           data model
    store.tsx          auth + realtime data providers
    actions.ts         writes + audit logging
    schedule.ts        payment schedule generation
    metrics.ts         KPIs, variance, alerts
    files.ts           document storage
firestore.rules        server-side security
.github/workflows/     GitHub Pages deployment
```
