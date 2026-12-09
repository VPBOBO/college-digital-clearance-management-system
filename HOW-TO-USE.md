# How to use the CDCMS demo

This guide explains the features that are currently available. The sample school and all sample records are fictional.

## Sign in

### Web portal

1. Start the backend and web app using [SETUP-WINDOWS.md](SETUP-WINDOWS.md).
2. Open <http://localhost:5173>.
3. Sign in with any of the seven fictional demo accounts:

| Username | Role / workspace |
|---|---|
| `admin` | Admin Portal — users, catalogs, templates, instructor assignments, clearance generation, audit log |
| `reviewer-a` | Office Reviewer Portal — Sample Office A items |
| `reviewer-b` | Office Reviewer Portal — Sample Office B items |
| `instructor-a` | Instructor Portal — items assigned to Sample Instructor A |
| `instructor-b` | Instructor Portal — items assigned to Sample Instructor B |
| `student-a` | Student Portal — Sample Student A clearance progress |
| `student-b` | Student Portal — Sample Student B clearance progress |

Default local demo password on a fresh seed: **`test123`**.

### Student Android app

Sign in using:

| Username | Student |
|---|---|
| `student-a` | Sample Student A |
| `student-b` | Sample Student B |

Password: **`test123`**.

For an emulator, set the app's API server URL to `http://10.0.2.2:3000`. For a physical phone using ADB reverse, use `http://localhost:3000`. Non-student accounts are rejected by the Android app and directed to the web portal.

## What each role can do

### System Administrators (`admin`)

- Manage user accounts, role assignments, office memberships, and password resets.
- Configure offices, academic programs, academic periods, student profiles, requirement definitions, and clearance templates.
- Configure instructor-to-student assignments (P4 demo boundary) before generating clearance requests.
- Assign clearance templates to students (creating immutable TD-R09 snapshots) and inspect the immutable admin audit log.

### Office Reviewers (`reviewer-a`, `reviewer-b`)

- View only the fictional clearance items assigned to their own office.
- Filter by `Pending`, `Approved`, `Rejected`, or `All`.
- Approve or reject a pending item (with rejection remarks enforced according to the requirement's remark policy) and view decision history.

### Instructors (`instructor-a`, `instructor-b`)

- View only the fictional student clearance items assigned directly to them under the P4 demo boundary.
- Filter by `Pending`, `Approved`, `Rejected`, or `All`.
- Approve or reject pending items and inspect the append-only instructor decision history.

### Students (`student-a`, `student-b`)

- View their own office and instructor clearance requirements on the web portal or Android app, including requirement code, responsible office or instructor, instructions, current status, reviewer remarks, and backend-calculated overall completion.
- Refresh the screen after an office reviewer or instructor records a decision.

## What is not available yet

- Formal institutional subject/section/enrollment mapping for instructor ownership (`IR-003`); P4 uses admin-configured instructor-to-student assignments as the demo boundary.
- Reopen, revoke, cancel, reassignment, or final sign-off workflows (excluded from the v0.3 MVP scope unless separately approved).
- Official Sample College policies or real clearance forms (all seeded data is fictional).

These are open project boundaries, not problems with your installation.

## Demo-only reminder

`test123` is intentionally simple and public so classmates can sign in to the local demo. Do not use it for personal accounts, real students, public hosting, or production.
