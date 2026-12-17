# CDCMS Web Portal Guide

The web portal (`web/`) is a React + Vite frontend (`npm run dev` on port `5173`, `npm run build` for production).

## Source Files (`web/src/`)

| File | Responsibility |
|---|---|
| `main.jsx` | App entry point. |
| `api.js` | Fetch wrapper for backend API requests with cookies. |
| `qrScan.js` | Extracts `CDCMS-<requestId>-<hex>` verification codes from scanned or pasted QR URLs/text. |
| `App.jsx` | Login screen, public verify view (`/?verify=<code>`), role switcher, student dashboard with `Show QR Pass` modal, and office review workspace. |
| `InstructorDashboard.jsx` | Subject and class adviser queue with QR lookup and matched-student banner. |
| `ReviewQueueToolbar.jsx` | Shared search, status filter, and QR scanner/paste toolbar. |
| `QuickRemarkChips.jsx` | Quick deficiency remark buttons. |
| `AdminDashboard.jsx` | Tab container for admin screens. |
| `AdminUsersTab.jsx` | User accounts and role management. |
| `AdminStudentImportCard.jsx` | Batch CSV student roster import with validation preview. |
| `AdminCatalogsTab.jsx` | Departments, academic years, terms, periods, classifications, programs, and offices. |
| `AdminTemplatesTab.jsx` | Requirement definitions and clearance templates. |
| `AdminInstructorAssignmentsCard.jsx` | Subject and class adviser assignments. |
| `AdminBulkAssignCard.jsx` | Cohort/template bulk clearance assignment. |
| `AdminClearanceOverviewCard.jsx` | Clearance overview table, CSV export, and QR lookup card. |
| `styles.css` | Shared styles and print slip layout. |

## QR Pass & Lookup Flow

- Students open **Show QR Pass** on their dashboard to display their signed verification QR code.
- Office staff, instructors, and admins can scan with a USB barcode scanner or paste a code/URL straight into the toolbar; `qrScan.js` extracts the code, calls `GET /api/verify/:code`, shows the matched student banner, and narrows the screen to that student.
- Opening `/?verify=<code>` directly works without logging in and displays live completion status and sign-offs.
