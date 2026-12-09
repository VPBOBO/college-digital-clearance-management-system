# Public GitHub Repository Safety Review — 2026-12-10 (`TS-18` / `TD-020`)

**Date:** 2026-12-10  
**Repository:** <https://github.com/VPBOBO/college-digital-clearance-management-system>  
**Branch / Commit reviewed:** `main` at `91043d7` (plus P7 handover docs branch)  
**Prior review:** [`PUBLICATION_REVIEW_2026-11-08.md`](PUBLICATION_REVIEW_2026-11-08.md)

---

## 1. Automated Working-Tree & Git History Checks (`TS-18`)

| Check | Command / Scope | Result | Notes |
|---|---|---|---|
| Tracked `.env`, key, keystore, and credential filenames | `git ls-files` across entire repository | **0 matches** (excluding intentional `backend/.env.example`) | No `.env`, `.pem`, `.key`, `.p12`, `.jks`, or keystore files are tracked. |
| Private machine paths (`/home/`, `/Users/`, `C:\Users\`) | `git grep` across tracked files (excluding documented Windows setup examples) | **0 matches** | No developer home directories or local machine details leaked. |
| Non-example database connection strings | `git grep` across tracked source/config files | **0 real credentials** | Only `backend/.env.example` placeholder, test fixtures, and ephemeral `ci_local_test_password` loopback URLs in `.github/workflows/ci.yml`. |
| Git commit author names and emails | `git log --format='%an <%ae>'` across full reachable history | **Clean (`users.noreply.github.com` only)** | No personal email addresses exposed in commit metadata. |
| Fictional institution naming (`ISSUE-012`) | Manual & grep check across public docs, seed data, and UI | **Clean (`Sample College` only)** | No unapproved real institution name, logo, or official form included. |

---

## 2. Still Open Under `TD-020`, `TD-R15`, and `TD-R17`

1. **Institutional publication, ownership, and licensing rules (`TD-R17`):** Written confirmation from the instructor/institution on public repository hosting, naming, and licensing rules remains open. **No open-source license file is included or implied.**
2. **Repository ownership & succession (`TD-R15`):** The repository remains hosted under the project owner's personal GitHub account (`VPBOBO`) for instructor visibility; long-term transfer/succession arrangements are not yet recorded.
3. **Final pre-submission re-check:** Repeat this `TS-18` scan if any new files, screenshots, or evidence logs are added before final presentation/submission.
