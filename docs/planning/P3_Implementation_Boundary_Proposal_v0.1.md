# CDCMS P3 Implementation Boundary Proposal

**Document ID:** CDCMS-P3-BOUNDARY-001 <br>
**Version:** 0.1 <br>
**Prepared:** 2026-12-04 <br>
**Status:** Proposal for owner review; not yet approved for implementation <br>
**Reviewed source commit:** `b8a76fbddca28a117a76b1c76222e1c3ae94ee12` <br>
**Reviewed branch:** `feat/td-r09-snapshot-implementation` <br>
**Archive:** `/tmp/CDCMS_P3_source_b8a76fbddca2.tar.gz` (SHA-256: `d0c6e4d64e29c168b204482c36ac3a4d747a54029f1491190517f52bb9246f4e`)

> **Authority and approval notice** <br>
> This document proposes an implementation boundary for product stage P3. It does not amend Requirements Baseline 0.1, approve any unresolved institutional policy, replace MVP Specification v0.3, or establish a new technical decision. The owner must explicitly approve the prototype boundaries identified below before implementation relies on them. The P3.1–P3.7 labels are local section labels in this proposal, not new baseline requirement IDs.

---

## 1. Purpose and review boundary

P3 is the stage for completing the fictional administrative configuration and clearance-assignment workflow. Its intended result is that an authorized administrator can configure the minimum sample academic and clearance data, create or maintain the associated fictional student and staff records, configure a template, and generate the right student-specific requirement records through the existing backend assignment use case.

This proposal identifies what is already present in the archived code, what exists only as seed/fixture data, what can proceed after an explicitly approved academic-prototype boundary, what must wait for an unresolved baseline question, and what remains mandatory immediately after P3. It is a planning and review document only. No production code, database, tests, or running services were changed or exercised to prepare it.

### 1.1 Source authority used

Use this order when interpreting the findings:

1. Requirements Baseline 0.1 and its modules remain the authoritative project requirements and open-question register. The baseline README distinguishes system requirements from unverified institutional information and says that `CONFIRMED` in section A means explicitly specified by the project owner, not confirmed by the college (`docs/requirements/README.md`, lines 31–47).
2. Owner-established technical decisions in `docs/decisions.md` control within their recorded scope. TD-R01 and TD-R09 are established, confirmed and required in that file (lines 43–45).
3. MVP Specification v0.3 is the owner-approved working MVP foundation, but its adoption does not amend the baseline or settle every proposed, conditional, open or deferred item (`docs/mvp/CDCMS_MVP_Requirements_Specification_v0.3.md`, lines 7–16 and 53–73).
4. The P2 technical design is the current technical reference for TD-R01 and TD-R09; it expressly says that TD-R07 and other still-open items are not established by that document (`docs/planning/P2_Technical_Design_Package_v0.2.md`, lines 6–10).
5. Actual source code is used to describe implementation only. Code, schema, fixtures and successful tests do not create institutional policy or amend requirements.

### 1.2 Evidence boundary

The archive checksum matches the SHA-256 reported by the project owner in the terminal. The archive contains 106 committed files and corresponds to the reported branch and commit above. The owner's pre-archive terminal output reported a clean working tree. The archive was produced from that commit, so the evidence below describes committed content at that source baseline.

`docs/development-progress.md` reports that the owner ran the updated TD-R09 test aggregate on 2026-12-04 and that it passed 116/116 tests with no failures or skips (lines 12–14). This proposal records that as repository-documented, owner-run evidence. The review itself did **not** rerun tests, install dependencies, start services, connect to PostgreSQL, apply migrations, or inspect a live database.

Negative-search findings are limited to the archived source paths and terms actually inspected. In particular, the route inventory below comes from the declarations in `backend/src/app.js`; the audit/classification/instructor-model search covered `backend/src/` and `web/src/`. These findings do not claim that no unpublished or unarchived work exists elsewhere.

---

## 2. Executive finding

The repository is not starting P3 from zero.

- The first integrated slice already contains shared server-managed authentication, student-owned clearance reads, office-scoped reviewer queues and decisions, processing-history writes, a backend assignment service, and TD-R09 request/requirement snapshots.
- The archived code includes the core assignment behavior that an administrator-facing generation endpoint should call. P3 should reuse and expose that service; it should not create a second assignment algorithm or bypass it with direct record inserts.
- The major P3 implementation gap is the administrator configuration path: no administrator CRUD API routes or configuration screens are present in the archived source. Existing sample configuration is created by the development seed.
- Academic reference data is incomplete. The physical schema has programs and one simplified `academic_periods` table, but no department, distinct academic-year and semester/term, or student-classification tables.
- The student profile is account-linked and program-linked in the current schema. Those dependencies must determine the order of account, academic-reference and profile creation.
- Instructor processing is a mandatory MVP capability after P3, not a dropped or optional feature. Its responsibility source remains a separate blocker under IR-I03; P3 must not invent an enrollment or subject/section model to make an instructor queue appear complete.
- Administrative configuration history is not currently persisted. `processing_history_events` records processing decisions; it is not a general configuration or security audit ledger.

The current development-progress page independently records the same top-level boundary: admin screens and instructor workflow are not implemented, and the full MVP is not finished (`docs/development-progress.md`, lines 18–26). The proposed work therefore completes P3 without claiming that P3 alone completes the MVP.

---

## 3. Current implementation inventory

| Area | Evidence-based current state | Boundary consequence |
|---|---|---|
| Authentication/session | The backend implements an opaque server-managed session, SHA-256 token-digest storage, expiry/account-active checks, role lookup and logout invalidation (`backend/src/auth.js`, lines 39–60, 63–90, 98–125 and 128–175; `backend/src/schema.sql`, lines 140–146). TD-R01 is owner-established (`docs/decisions.md`, line 43; P2, lines 60–64). | Reuse the existing authentication mechanism. Do not introduce JWT or a second session mechanism as part of P3. This does not settle account provisioning under RP-I04. |
| Role catalog and role assignments | The schema has `role_catalog` and `user_role_assignments`; the seed ensures all six baseline role values (`backend/src/schema.sql`, lines 1–20; `backend/src/seed.js`, lines 155–160). The current authorization helper checks a named role (`backend/src/auth.js`, lines 106–125). | Preserve the six role values. Do not infer multi-role policy from the schema, which can store more than one assignment; RP-I03 remains UNKNOWN/UNDECIDED (`docs/requirements/roles-permissions.md`, lines 47–53). |
| Student profile structure | `student_profiles.user_id` is `NOT NULL` and `UNIQUE`, references `user_accounts`, and `student_number`, `full_name` and `program_id` are also `NOT NULL` (`backend/src/schema.sql`, lines 53–60). | A profile cannot be created first or without an account and program. P3 must create/reference the account and active program before creating a profile. |
| Assignment eligibility | The assignment service validates that the student profile, user account and program are active, and that the template and academic period are active (`backend/src/assignment-service.js`, lines 95–114). | A profile with a missing, inactive or unresolved program is not eligible for assignment. |
| Academic reference data | `programs` and a simplified `academic_periods(code, label, is_active)` table exist (`backend/src/schema.sql`, lines 23–35). The P2 inventory states that separate departments, academic-year/semester structure, student-classification catalog and year-level catalog are absent (`docs/planning/P2_Technical_Design_Package_v0.2.md`, lines 46–57). | Existing tables are a partial starting point, not completed AS-005/AS-006 management. Preserve the existing academic-period reference used by templates and requests while designing the missing dimensions. |
| Offices and staff-office links | `offices` and `office_staff_assignments` exist, including active flags and a unique user/office pair (`backend/src/schema.sql`, lines 37–51). | Reuse the current office-scoped responsibility model for P3. A user-facing create/edit/deactivate workflow is still absent. |
| Requirement configuration | The schema contains `requirement_definitions`, `clearance_templates` and `template_requirements`, including mandatory status, per-template rejection-remark setting and nullable program applicability (`backend/src/schema.sql`, lines 62–88). | The persistence foundation exists, but there is no administrator API/UI for maintaining it. Current requirement definitions have no instructions/description column. |
| Assignment generation | `assignClearanceForStudent` performs a transaction, evaluates active/program-applicable template requirements, rejects a configuration with no applicable mandatory item, prevents duplicate requests, and inserts student-specific records (`backend/src/assignment-service.js`, lines 16–20, 95–129, 132–181 and 183–227). | Keep this as the single assignment use case. The new admin operation should validate the caller's request and invoke this service rather than duplicate its logic. |
| TD-R09 snapshots | Request snapshots preserve template, academic-period and student-program context; requirement snapshots preserve requirement identity, mandatory/rejection policy, applicability-program and responsible-office context (`backend/src/schema.sql`, lines 90–124 and 187–211; assignment service, lines 132–155 and 183–209). Historical reads use snapshot values in the API (`backend/src/app.js`, lines 84–102, 116–141 and 205–261). | Treat TD-R09 as implemented in this baseline. Do not reintroduce a versioned-template framework or a second assignment-history table. Do not add classification or instructor snapshots without a separate decision. |
| Processing history | The schema has `processing_history_events`, an actor, previous/new status, remark and timestamp; database triggers reject update/delete/truncate, and request/record references restrict deletion (`backend/src/schema.sql`, lines 128–138 and 148–185). A review decision writes the state change and event in one transaction (`backend/src/app.js`, lines 144–203). | This proves a processing-decision history path exists. It does not prove administrative configuration history or security-event persistence exists. |
| API routes | The route declaration inventory contains health, login/logout, `/api/me`, office-staff review list/detail/decision, and student clearance read endpoints only (`backend/src/app.js`, lines 56–79, 81–109, 111–142, 144–203, 205–230 and 232–262). | No `/api/admin` or administrator configuration CRUD route was found in this file. |
| Web screens | The web app routes users with the office-personnel role to `StaffDashboard`, students to `StudentDashboard`, and shows a message that administrator configuration is planned for a later increment for other roles (`web/src/App.jsx`, lines 135–150). | The admin configuration UI is not implemented. The current seed supplies configuration. |
| Instructor workflow | The seed creates admin, two office reviewers and two students; it seeds the instructor role value but does not create an instructor account (`backend/src/seed.js`, lines 155–189). The web app has no instructor dashboard branch (`web/src/App.jsx`, lines 135–150). The project progress page says the instructor workflow is not implemented (`docs/development-progress.md`, line 19). | Instructor account and review screens remain required post-P3. The assignment mechanism must wait on IR-I03. |
| Administrative/security events | The schema's table inventory ends with `processing_history_events` and `app_sessions`; no dedicated `audit_events`, configuration-history or security-event table/write path was found in the inspected backend/web source. The MVP conceptual model names `AuditEvent` but leaves details open (`docs/mvp/CDCMS_MVP_Requirements_Specification_v0.3.md`, lines 490–510). | P3 must not describe processing history as a complete administrative/security audit system. Approve a minimal admin configuration-event design before implementing configuration mutations. |

---

## 4. Proposed P3 boundary and required status tags

The tags below describe the state of each capability relative to the reviewed commit. Every row has exactly one tag.

| Capability | Status tag | Evidence, prerequisites and limits |
|---|---|---|
| Shared web/Android backend authentication using TD-R01 server-managed sessions | **[ALREADY IMPLEMENTED — CITED]** | Implemented in `backend/src/auth.js` and `app_sessions`; owner-established in `docs/decisions.md`, line 43. AUTH verification remains distinct from the decision itself. |
| Six baseline role values and account-role persistence | **[ALREADY IMPLEMENTED — CITED]** | Schema and seed include six baseline role values (`backend/src/schema.sql`, lines 1–20; `backend/src/seed.js`, lines 155–160). Actual institutional role usage and multi-role policy remain open. |
| Student read-own clearance API and first-slice Android student client (plus the web student view) | **[ALREADY IMPLEMENTED — CITED]** | Read-own authorization and 404 concealment are implemented in `backend/src/app.js`, lines 205–262; Android login/session and student-clearance view are in `android/app/src/main/java/com/samplecollege/cdcms/MainActivity.java`, lines 31–34, 112–132 and 150–183; the web student screen is in `web/src/App.jsx`, lines 108–133. P3 does not need to rebuild the student read path. |
| Office-personnel queue, office-scope check, approve/reject and processing history | **[ALREADY IMPLEMENTED — CITED]** | Routes and transactional decision/history behavior are in `backend/src/app.js`, lines 81–203; office and user references are in `backend/src/schema.sql`, lines 37–51 and 128–138. This does not implement instructor processing. |
| Existing office/program/period/requirement/template sample data | **[FIXTURES / EXISTING SEED DATA]** | The development seed creates fictional programs, periods, offices, reviewers, students, definitions, template and template-requirement entries (`backend/src/seed.js`, lines 164–200). Seed data is not editable configuration UI and is not institutional data. |
| Existing backend assignment service, program applicability, idempotency and TD-R09 snapshots | **[ALREADY IMPLEMENTED — CITED]** | `backend/src/assignment-service.js`, lines 16–20, 95–181 and 183–227; schema snapshot fields in `backend/src/schema.sql`, lines 90–124 and 187–211. P3 should call this use case. |
| Administrator account creation/update/deactivation, role assignment and student-profile management UI/API | **[AFTER OWNER-APPROVED PROTOTYPE BOUNDARY]** | MVP FR-001 and FR-007 require fictional account/student administration (`CDCMS_MVP_Requirements_Specification_v0.3.md`, lines 392–405). RP-I04 remains UNKNOWN/UNDECIDED (`roles-permissions.md`, lines 47–53). Approve a demo-only provisioning and initial-password procedure first; do not imply an institutional account policy. |
| Department/program and academic-year/semester/term maintenance UI/API | **[AFTER OWNER-APPROVED PROTOTYPE BOUNDARY]** | AS-005 and AS-006 are CONFIRMED/REQUIRED (`academic-structure.md`, lines 15–16); MVP FR-008 is Must (`CDCMS_MVP_Requirements_Specification_v0.3.md`, lines 398–405). Use fictional data and a generic model. Do not infer the real department/program list or term structure (AS-I02, AS-I03 and AS-I05 remain UNKNOWN/UNDECIDED; `academic-structure.md`, lines 28–35). |
| Student-classification catalog maintenance | **[AFTER OWNER-APPROVED PROTOTYPE BOUNDARY]** | SC-001 and SC-002 are CONFIRMED/REQUIRED and require configurable values; sample Regular/Irregular entries are fictional (`student-classifications.md`, lines 11–21). Catalog maintenance can proceed with clearly fictional entries; the values must not affect applicability until SC-I03 is resolved. |
| Office and office-staff assignment maintenance UI/API | **[AFTER OWNER-APPROVED PROTOTYPE BOUNDARY]** | Schema tables exist (`backend/src/schema.sql`, lines 37–51), while MVP FR-010/011 require admin management (`CDCMS_MVP_Requirements_Specification_v0.3.md`, lines 407–417). The prototype may use System Administrator-only configuration after owner approval; maintain current office-scoped reviewer authorization. |
| Requirement-definition, template, template-requirement and program-applicability maintenance UI/API | **[AFTER OWNER-APPROVED PROTOTYPE BOUNDARY]** | Base tables and program-level assignment logic exist (`backend/src/schema.sql`, lines 62–88; assignment service, lines 116–129). MVP FR-012/014/015 require configuration (`CDCMS_MVP_Requirements_Specification_v0.3.md`, lines 407–418). Approve the System Administrator-only sample boundary; RP-I07 remains institutionally unresolved. |
| Requirement instructions/description field, student display and assignment-time preservation | **[AFTER OWNER-APPROVED PROTOTYPE BOUNDARY]** | MVP FR-013 and FR-031 require instructions/description (`CDCMS_MVP_Requirements_Specification_v0.3.md`, lines 411–417 and 442–449). P2 says the current schema has no such field and it must not be added as part of TD-R09 without separate justification/approval; if added, its effective value must also be snapshotted (`P2_Technical_Design_Package_v0.2.md`, line 210). Approve the field and its snapshot/read behavior as a separate P3 design item. |
| Administrator-triggered assignment endpoint and generation screen that call the existing service | **[AFTER OWNER-APPROVED PROTOTYPE BOUNDARY]** | MVP FR-018/019 require admin selection and backend assignment (`CDCMS_MVP_Requirements_Specification_v0.3.md`, lines 420–428); execution plan P3 calls for generation and UI (`CDCMS_MVP_Scope_Decision_and_Team_Execution_Plan_v0.3.md`, lines 224–238). Must use `assignClearanceForStudent`; do not insert request/requirement rows directly from a route. |
| Durable history of administrator configuration mutations and assignment generation | **[AFTER OWNER-APPROVED PROTOTYPE BOUNDARY]** | MVP NFR-007 and conceptual `AuditEvent` require relevant configuration/security history without secrets (`CDCMS_MVP_Requirements_Specification_v0.3.md`, lines 469–484 and 490–510). No corresponding write path was found in the inspected code. The minimum event set, field redaction and actor semantics must be approved before mutation endpoints ship. Default recommendation: include this in P3; deferral requires an explicit owner decision. |
| Classification-driven requirement applicability | **[MUST WAIT]** | SC-003 is PROVISIONAL/CONDITIONAL; SC-I03 is UNKNOWN/UNDECIDED (`student-classifications.md`, lines 11–21). Build the catalog, but do not use classification to select requirements or approvers until its effect is confirmed and approved. |
| Instructor-to-student responsibility data model, source, matching rule and instructor-specific assignment snapshots | **[MUST WAIT]** | IR-003 is PROVISIONAL/CONDITIONAL; IR-I03 is UNKNOWN/UNDECIDED (`instructor-responsibilities.md`, lines 11–23). AS-009 and AS-I08 are also unresolved (`academic-structure.md`, lines 17–20 and 28–35). Do not invent enrollment, subject, section or import relationships. |
| Institutional account-provisioning policy, real account identifiers and initial-password/reset ownership | **[MUST WAIT]** | RP-I04 and RP-I05 are UNKNOWN/UNDECIDED (`roles-permissions.md`, lines 47–53). A fictional demo-only account creation boundary may be approved separately; it does not settle institutional policy. |
| Institutional multi-role-per-user rule | **[MUST WAIT]** | RP-I03 remains UNKNOWN/UNDECIDED (`roles-permissions.md`, lines 47–53). One role per demo account is only a fixture choice; the schema's ability to store multiple role rows is not policy approval. |
| Any expansion of cross-office reviewer visibility beyond the current office-scoped design | **[MUST WAIT]** | RP-I06 is UNKNOWN/UNDECIDED (`roles-permissions.md`, lines 47–53). Retain the current active-office-assignment check; do not broaden visibility by assumption. |
| Instructor demo account and instructor review/approve/reject screens and workflow | **[MANDATORY — POST-P3]** | IR-001 and IR-002 are CONFIRMED/REQUIRED; IR-004 is PROVISIONAL/REQUIRED (`instructor-responsibilities.md`, lines 11–14). The MVP includes instructor processing as an essential feature and requires one or two sample instructors (MVP-008, MVP-016; `mvp-scope.md`, lines 18 and 26). Build this as the next mandatory MVP stage, keeping instructor work distinct from office work. |
| Department-personnel and department-head clearance queues or approval workflows | **[MUST WAIT]** | RP-I01 and RP-I02 are UNKNOWN/UNDECIDED; RP-M08/RP-M09 are conditional (`roles-permissions.md`, lines 33–53). Department data maintenance does not authorize department-role processing. |

### 4.1 What the tags do not mean

- `[ALREADY IMPLEMENTED — CITED]` means that the specified backend/schema/client behavior is present in this archived source. It does not claim that every related admin screen or acceptance criterion is complete.
- `[FIXTURES / EXISTING SEED DATA]` means that fictional sample records are generated by seed code. Seed data is not an administrator-maintainable workflow.
- `[AFTER OWNER-APPROVED PROTOTYPE BOUNDARY]` means implementation can proceed after the project owner explicitly approves the limited classroom-demo behavior, access boundary and data assumptions. It does not close the corresponding institutional question.
- `[MUST WAIT]` means the linked open/conditional decision blocks that specific capability. It does not block unrelated configuration work that can use fictional, non-policy data.
- `[MANDATORY — POST-P3]` means the capability remains required for MVP completion after the P3 configuration/assignment stage. It must not be dropped merely because its assignment source remains unresolved.

---

## 5. P3 dependency order

The order below reflects current foreign-key and service dependencies. Some design and UI work can proceed in parallel, but the data lifecycle must respect the prerequisites.

### P3.1 — Approve the prototype boundary and the remaining technical gates

Before adding administrative mutation routes, obtain owner approval for the following narrow decisions:

1. **Administrator scope:** confirm that only the fictional `System Administrator` account can create/update/deactivate the sample accounts, academic reference data, offices, requirement definitions, templates, applicability and assignment requests in the classroom prototype. This is a proposal boundary, not an institutional finding; keep administrator approval authority over clearance items disabled by default.
2. **Account provisioning:** define how a demo administrator creates an account and sets or issues its initial password. The process must hash through the backend with Argon2id, never return or log a password hash, and must not be described as the institution's account-provisioning policy. RP-I04 remains open outside this demo boundary.
3. **Role assignment:** retain all six baseline role values. Use one role per demo account only as the current fixture convention. Do not add a custom permission editor or decide the institutional multi-role rule. TD-R07 remains RECOMMENDED / PROVISIONAL / UNDECIDED; RP-I03 remains open.
4. **Template ownership:** use System Administrator-only template maintenance for this prototype only if the owner accepts that boundary. RP-I07 remains UNKNOWN / UNDECIDED institutionally.
5. **Academic data shape:** use configurable fictional department, program, academic-year and semester/term values. Keep academic year distinct from semester/term, and keep the existing academic-period association/reference needed by templates and request snapshots. Do not assume the institution's actual names, number of terms or parent-child arrangements.
6. **Description/instructions:** decide whether to add the MVP-required description/instructions field. If accepted, define its snapshot columns and read behavior together; do not treat it as already covered by the existing TD-R09 snapshot set.
7. **Administrative events:** approve the minimum admin configuration/assignment event list, actor attribution, access scope, redaction and same-transaction recommendation in §8. If the owner chooses to defer administrative event persistence, record that explicit scope decision; do not silently omit it.
8. **Migration approach:** decide whether the current guarded schema-runner pattern is sufficient for these incremental schema changes or whether a separate migration tool is justified. TD-R11 remains OPEN / UNKNOWN / UNDECIDED (`docs/decisions.md`, line 64); any new tool must satisfy TD-010 and include alternatives/complexity analysis.

Do not use a prototype approval to change the baseline's institutional statuses. Keep fictional records clearly labelled and replaceable.

### P3.2 — Build academic reference data before dependent profiles and templates

Recommended dependency order:

1. Departments and programs. AS-005 requires administrators to manage both. The relationship between departments and programs is not confirmed; avoid hardcoding a one-to-one relationship. The owner can approve a simple generic association or retain independent records for the prototype.
2. Academic years and semesters/terms. AS-006 requires both to be manageable. P2 says these are distinct concepts and that an optional `AcademicPeriod` association must not replace them (`P2_Technical_Design_Package_v0.2.md`, lines 300–304).
3. Academic period association used by a clearance template. Preserve the current `academic_periods` reference or migrate it deliberately: `clearance_templates.academic_period_id` and `clearance_requests.academic_period_id` currently reference it (`backend/src/schema.sql`, lines 23–28, 70–76 and 90–104). TD-R09 also preserves academic-period code and label on the request. Existing snapshots must not be rewritten by an academic-structure migration.
4. Student classification catalog. SC-001/SC-002 require classification values to be configurable data. Keep example values fictional. Do not make classification determine applicability until SC-003/SC-I03 are resolved.
5. Add year-level, subject, section or enrollment records only if a confirmed applicability or instructor assignment rule requires them. AS-007 is conditional and AS-009 is undecided (`academic-structure.md`, lines 17–20); avoid building a full SIS.

### P3.3 — Create accounts and role assignments before student profiles

The current physical model requires a user account before a student profile:

- `student_profiles.user_id` is a required unique foreign key to `user_accounts`.
- `student_number`, `full_name` and `program_id` are required.
- `program_id` references an existing program (`backend/src/schema.sql`, lines 6–20 and 53–60).

Therefore create/validate the fictional account first, assign its demo role under the approved prototype convention, verify that the selected program exists and is active, and then create the student profile. The current assignment service also requires the profile, linked account and program to be active (`backend/src/assignment-service.js`, lines 95–104). A profile with no active program cannot be assigned clearance through the current service.

Staff accounts must likewise exist before an `office_staff_assignments` row can be created (`backend/src/schema.sql`, lines 44–50). Do not create a profile-only student or an office assignment against a nonexistent user. Account deactivation must preserve history; self-service password reset is not a P3 requirement and remains tied to unresolved provisioning policy.

### P3.4 — Configure offices and office-staff assignments

Create or select an active office before creating a requirement definition that references it. Create or select an existing user account before assigning that user to an office. Keep the existing backend rule that an office reviewer can access only records for an active office assignment; the reviewer list and decision route enforce that scope (`backend/src/app.js`, lines 111–142 and 163–170).

The current schema preserves office identity in each assigned requirement snapshot, but it does not preserve the historical validity dates of office-staff membership. P2/change history explicitly leaves office-staff membership valid-time history outside the current TD-R09 snapshot implementation (`docs/change-log.md`, lines 24–33 and 46–55). Do not claim that TD-R09 has solved that separate RH-003 issue.

### P3.5 — Configure requirement definitions and templates

After offices and academic periods are available:

1. Create/edit/deactivate reusable requirement definitions with unique code, display name and responsible office.
2. If separately approved, add the description/instructions field and include it in the student-specific assignment snapshot and student read response. The current schema's `requirement_definitions` table has only code, name, office and active state (`backend/src/schema.sql`, lines 62–68).
3. Create a template for an active academic period.
4. Add template-requirement associations with mandatory/optional setting, per-template `remark_required_on_reject`, and the current simple program applicability field. The rejection-remark setting belongs to `TemplateRequirement`, not the reusable requirement definition (`backend/src/schema.sql`, lines 78–88; MVP crosswalk, lines 67–72).
5. Validate that the template yields at least one applicable mandatory requirement for each selected student. The assignment service already rejects a zero-mandatory applicable set (`backend/src/assignment-service.js`, lines 116–129).

Do not implement a general-purpose rule engine. The current assignment service supports program applicability and all-program (`NULL`) applicability. New dimensions such as classification, year level, subject or section need their own approved rule and test, rather than being added speculatively.

### P3.6 — Expose assignment through the existing backend use case

The admin screen should select an active template/period and a set of fictional students, show a clear confirmation, and call a protected backend endpoint. The endpoint should:

- authenticate the caller and authorize the approved System Administrator capability on the server;
- validate student/template identifiers and active status;
- invoke `assignClearanceForStudent` for each selected student (or a deliberately designed batch wrapper around that use case);
- return a per-student result that distinguishes a newly created assignment from an existing idempotently reused request; and
- never accept client-submitted final statuses, snapshots or office ownership as authoritative input.

The service already runs a transaction, loads the effective assignment context, filters inactive/non-applicable entries, checks the mandatory requirement count, uses a unique request key, and inserts snapshots (`backend/src/assignment-service.js`, lines 16–20, 21–90, 95–129, 132–181 and 183–227). Do not reimplement these rules in React or copy the service's SQL into a route.

A batch wrapper needs its own failure policy: decide whether one student's invalid configuration rolls back only that student's assignment or the entire batch. Do not silently choose all-or-nothing semantics. A simple first prototype may call the single-student service in a controlled loop and show the result per student, provided the operation is authorized and the behavior is documented.

### P3.7 — Verify the configuration-to-assignment path and update evidence

P3 exit evidence should include the existing MVP traceability scenarios TS-03 (office configuration), TS-04 (requirement/template configuration), and TS-06 (assignment/persistence). TS-05 applicability preview is optional and explicitly not a MAC-004/MAC-005 gate (`CDCMS_MVP_Requirements_Specification_v0.3.md`, lines 676–689; crosswalk, lines 145–150 and 167–172).

The feature should not be marked Verified until the team has run and recorded the actual tests. Positive, negative, authorization, history-preservation and invalid-configuration cases are required. This proposal does not run or claim those tests.

---

## 6. Data and history rules for P3

### 6.1 Preserve TD-R09 as already selected and implemented

TD-R09 selects assignment-time snapshots of effective configuration and responsibility values while retaining stable source references; processing history remains separate and append-only. Full configuration versioning, a separate assignment-history table and retroactive correction/reassignment are not approved (`docs/decisions.md`, line 44; P2, lines 142–198).

The existing request-level snapshot group contains template code/name, academic-period code/label and student-program identity. The requirement-level group contains requirement identity, mandatory/rejection policy, applicable-program context and responsible-office identity (`backend/src/schema.sql`, lines 90–124 and 187–211). Historical student/staff reads use those values, not live definition/template labels (`backend/src/app.js`, lines 84–102, 116–141 and 205–261).

A configuration edit after assignment must affect future assignments only. P3 should test that an existing request continues to display its original snapshot after a reusable configuration edit, and that a later assignment captures the updated effective value. Do not add a retroactive update or reassignment action.

### 6.2 Deactivate or retire records that are historical referents

The P2 TD-R09 design says to retain referenced source rows and deactivate/retire them so they are not used for new assignments; do not delete them or add retroactive correction/reassignment (`P2_Technical_Design_Package_v0.2.md`, lines 173–198). RH-006 is currently PROVISIONAL / REQUIRED (`records-and-history.md`, lines 18–21), so describe this as the selected P2 implementation direction and proposed P3 lifecycle rule, not as a baseline institutional deletion policy.

For P3, prefer active/inactive state changes for offices, programs, periods, definitions, templates, template requirements, accounts and student profiles that are referenced by existing records. Do not cascade-delete clearance requests, requirement records or processing events. The schema already uses RESTRICT for request/record and record/history references and protects processing events from update/delete/truncate (`backend/src/schema.sql`, lines 106–138 and 148–185).

### 6.3 Limits of current historical preservation

The existing snapshots preserve office responsibility at the office identity level. They do not implement historical valid-from/to membership for an office employee, instructor assignment snapshots, or an institutional correction/reassignment workflow. The TD-R09 change record explicitly states that instructor responsibility history and office-staff membership valid-time history remain out of scope and that RH-003 remains open (`docs/change-log.md`, lines 24–33 and 46–55).

The legacy backfill can copy only the values currently linked to an older record; it cannot reconstruct a former value that was already changed before snapshots were added (P2, lines 163–171; change log, lines 31 and 53). Do not describe a successful backfill as recovering unavailable historical states.

### 6.4 Do not snapshot classification or instructor responsibility by assumption

P2's TD-R09 field map deliberately snapshots program and office context, not every student-profile attribute; it says not to snapshot classification and not to add instructor snapshot fields until IR-003 is resolved (P2, lines 189–210). Keep classification as configurable reference data only until the owner approves a use that affects applicability. Keep instructor-specific assignment and snapshots blocked on IR-I03.

---

## 7. Administrative configuration history and security events

The MVP conceptual model includes an `AuditEvent` for relevant administrative/security activity without secrets, and MSPEC-NFR-007 requires preservation of relevant processing/configuration history while prohibiting secret/password logging (`CDCMS_MVP_Requirements_Specification_v0.3.md`, lines 469–484 and 490–510). The inspected schema/source currently has processing decision history but no dedicated admin configuration or security event persistence. These are different categories and must not be conflated.

### 7.1 Processing history — already implemented

`processing_history_events` stores requirement-record actor, previous status, new status, optional remark and timestamp. The office decision handler updates the requirement and inserts its history event inside one transaction (`backend/src/schema.sql`, lines 128–138 and 167–185; `backend/src/app.js`, lines 144–203). This is the processing-decision record. It is not a configuration audit table.

### 7.2 Administrative configuration history — include in P3 by default

The default P3 recommendation is to persist a concise event whenever an administrator creates, edits or deactivates a configuration object, changes a role or office assignment, changes a student profile used for clearance, or generates a student assignment. At minimum, the event should identify:

- the authenticated actor (user ID);
- event timestamp;
- action category (create, update, deactivate, assignment generated, or another specifically approved mutation);
- entity type and entity identifier;
- a controlled list of changed field names and safe before/after values where appropriate; and
- the outcome/reference ID for an assignment generation event.

Do not store full password values, password hashes, session tokens, cookies, session-token digests, database connection strings, API credentials or other secrets. Do not log unrestricted request bodies. Student-profile changes should use a deliberately limited field set; do not copy all personal/student data into an event by default.

**Recommended integrity behavior:** write the configuration mutation and its admin audit event in the same PostgreSQL transaction so they either both commit or both roll back. This is a design recommendation for owner review, not an already established TD decision. The event categories, redaction rules, administrator read access, actor treatment for seed-created records and RH-008/RH-009 retention/correction handling must be agreed before implementation.

The activity-history screen itself is optional/deferred under MVP-021/RP-M16; an optional screen does not remove the need to persist the relevant events required by the approved history scope (`mvp-scope.md`, lines 35–42; `roles-permissions.md`, lines 39–41).

### 7.3 Security events — identify the gap; do not silently enlarge P3

No durable security-event table/write path was found in the inspected `backend/src/` and `web/src/` source. Relevant security event candidates (such as failed sign-in, successful sign-in, logout/session invalidation, expired session rejection, role denial and assignment-scope denial) require an owner-approved event list, privacy/redaction rules and access/retention policy before they are recorded. Do not assume every request or every failure must be retained.

Login lockout and request rate limiting are explicitly documented as deferred in the first-slice pilot (`docs/implementation/FIRST_SLICE_IMPLEMENTATION_PILOT.md`, line 90). They are not implemented and must not be represented as present or automatically pulled into P3 by an audit-event proposal. Reconsider them only through a separately approved scope/security decision.

### 7.4 Event-gap status summary

| Category | Current status in reviewed source | P3 handling |
|---|---|---|
| Requirement processing decisions | Implemented in `processing_history_events`, with append-only database triggers and transaction coupling. | Reuse; do not merge it into admin configuration history. |
| Admin configuration mutations and assignment-generation events | No durable event table/write path found. Conceptual `AuditEvent` and NFR-007 exist in the MVP spec. | Include by default in P3 after event fields, actor semantics and redaction are approved. Deferral requires an explicit owner decision. |
| Authentication/authorization/security event telemetry | No dedicated durable event persistence found in inspected source; exact event categories/policy remain unspecified. | Keep separate from configuration history. Approve scope before implementing; do not invent broad monitoring. |
| Login lockout and request rate limiting | Explicitly deferred; not implemented (`FIRST_SLICE_IMPLEMENTATION_PILOT.md`, line 90). | Remain deferred unless separately approved. |
| Activity-history user interface | Optional/deferred under MVP-021 and RP-M16. | Not a P3 exit gate. |

---

## 8. Open-decision boundaries that must remain visible

| Item | Current status in baseline/decision source | P3 consequence |
|---|---|---|
| TD-R07 — fixed roles/per-role permission mapping | RECOMMENDED / PROVISIONAL / UNDECIDED (`docs/decisions.md`, line 54). | A simple fixed backend authorization policy is the current recommendation, not an approved permission editor. Do not introduce custom permissions or direct per-user overrides without a new decision. |
| TD-R10 — manual academic master-data entry first | RECOMMENDED / PROVISIONAL / UNDECIDED (`docs/decisions.md`, line 56). | Manual entry is a sensible demo candidate; retain it as a prototype choice requiring owner acceptance, not a confirmed institutional data-source policy. AS-I08 remains open. |
| RP-I03 — multi-role policy | UNKNOWN / UNDECIDED (`roles-permissions.md`, line 49). | One role per demo account is a fixture choice only. Do not encode a permanent single-role constraint or claim the institution supports multiple roles. |
| RP-I04 — account creator and initial password/reset responsibility | UNKNOWN / UNDECIDED (`roles-permissions.md`, line 50). | Approve the demo account lifecycle separately; do not claim it resolves institutional provisioning. |
| RP-I06 — cross-office visibility | UNKNOWN / UNDECIDED (`roles-permissions.md`, line 52). | Retain current office-scoped access. Do not add broad visibility. |
| RP-I07 — requirement-template ownership | UNKNOWN / UNDECIDED (`roles-permissions.md`, line 53). | System Administrator-only template configuration may be approved for the prototype; institutional ownership stays unknown. |
| AS-I02 / AS-I03 / AS-I05 / AS-I08 | UNKNOWN / UNDECIDED (`academic-structure.md`, lines 28–35). | Use fictional values and generic configurable structures. Do not insert real college data or hardcode actual term rules. |
| SC-I01 to SC-I04; SC-003 | Institutional list/criteria/effects/owner unresolved; SC-003 is PROVISIONAL / CONDITIONAL (`student-classifications.md`, lines 11–21). | Maintain sample classification values as data only. Do not use them to alter assignment applicability yet. |
| IR-003 / IR-I03 | IR-003 is PROVISIONAL / CONDITIONAL; IR-I03 is UNKNOWN / UNDECIDED (`instructor-responsibilities.md`, lines 13 and 20–23). | Instructor workflow remains mandatory post-P3, but its assignment source must wait for an authoritative answer or explicitly approved, clearly fictional substitute. |
| IR-001 / IR-002 / IR-004 | IR-001/002 are CONFIRMED / REQUIRED; IR-004 is PROVISIONAL / REQUIRED (`instructor-responsibilities.md`, lines 11–14). | Keep instructor work as a mandatory next MVP phase; do not collapse it into office processing. |
| AW-I05 — final sign-off | Open. Final sign-off is excluded from the default MVP (`CDCMS_MVP_Scope_Decision_and_Team_Execution_Plan_v0.3.md`, lines 22–43). | No final-approver screen, `CLEARED` state or certificate/output is part of P3. `Requirements Complete` is not institutional final clearance. |
| RH-008 / RH-009 — retention and historical correction | UNKNOWN / UNDECIDED (`records-and-history.md`, lines 18–23). | Do not invent retention periods or correction authority. Preserve events; leave policy handling open. |
| TD-R11 — additional tools/migrations | OPEN / UNKNOWN / UNDECIDED (`docs/decisions.md`, line 64). | Do not add a migration framework, ORM or other dependency merely for convenience; justify any addition under TD-010. |

---

## 9. Conflicts, stale references and implementation gaps

These are review findings against the archived commit. They are not automatic change requests to the baseline. The proposed P3 source change is limited to this new document; any alignment edits to existing files should be handled as a separate reviewed documentation change.

### 9.1 Stale technical-decision statuses

The current decision register says TD-R01 and TD-R09 are ESTABLISHED / CONFIRMED / REQUIRED (`docs/decisions.md`, lines 43–45). P2 repeats those current states (`P2_Technical_Design_Package_v0.2.md`, lines 60–64 and 142–146), and the change log records CHG-004, CHG-005 and CHG-006/007 (`docs/change-log.md`, lines 24–60).

Several earlier documents still contain pre-approval wording and should be treated as stale status references, not competing decisions:

- `docs/mvp/CDCMS_MVP_Requirements_Specification_v0.3.md`: lines 43, 150, 223, 426, 744 and 751 still describe TD-R09 or TD-R01 as unresolved.
- `docs/mvp/CDCMS_MVP_Traceability_Crosswalk_and_Issue_Register_v0.3.md`: the history-implementation summary at line 34, the TD-R01 note at line 57, the template/history notes at lines 69, 75, 82, 106 and 112, the TS-06/TS-10 notes at lines 148 and 152, issue 019 at line 200, and the owner/team checklist at line 245 retain pre-decision wording or say the snapshot/history method is still open.
- `docs/planning/CDCMS_MVP_Scope_Decision_and_Team_Execution_Plan_v0.3.md`: lines 51–53 and 66, the database-stack note at line 88, and dependent P2/P3/P4 work and principles (including lines 211–213, 220, 231–232, 247–248, 252, 261, 325 and 346) still describe one or both decisions as pending or instruct the team to select a history technique later.
- `docs/implementation/First-Slice_Technical_Contract_Draft_0.3.md`: lines 45, 71, 94, 228–239, 250–261 and 265 retain unresolved TD-R01/TD-R09 language. This remains a draft, and the decision register/P2 package supersede those status statements.
- `docs/requirements/records-and-history.md`, line 9, still describes the mechanism as something to be decided at database-design stage.

Recommended follow-up: when the owner authorizes a separate documentation-alignment change, update only these stale technical-status statements and related descriptions. Do not change the underlying baseline requirement statuses or reinterpret the historical approval date.

### 9.2 Required instructions/description field is not in the physical schema

MVP FR-013 requires a requirement definition to support instructions/description, and FR-031 requires the student view to show it (`CDCMS_MVP_Requirements_Specification_v0.3.md`, lines 411–417 and 442–449). The current schema has only definition code/name/office/active state (`backend/src/schema.sql`, lines 62–68), and current student query/UI returns and displays requirement name/code/status/remark without instructions (`backend/src/app.js`, lines 205–229; `web/src/App.jsx`, lines 125–130). P2 explicitly says not to add this field as part of TD-R09 and requires separate justification/approval; if later added, the effective value must be snapshotted (`P2_Technical_Design_Package_v0.2.md`, line 210). This is an MVP gap requiring explicit P3 design approval.

### 9.3 Academic-structure gap

AS-005/AS-006 require administrator management of departments/programs and academic years/semesters (`academic-structure.md`, lines 15–16). The current schema contains `programs` and a single `academic_periods` table but no department, separate academic-year/term or student-classification table (`backend/src/schema.sql`, lines 23–35 and table inventory). P2 also records these missing dimensions (`P2_Technical_Design_Package_v0.2.md`, lines 46–57). P3 must fill the generic configurable data model using fictional values without claiming institutional names or structure.

### 9.4 Admin configuration API and UI gap

The complete route declaration inventory in `backend/src/app.js` contains only health, authentication, `/api/me`, office reviewer and student routes (lines 56–262); no admin configuration CRUD routes are present. The web application explicitly renders a planned-later message for accounts that are neither office personnel nor students (`web/src/App.jsx`, lines 135–150). Seed code currently creates the fixture configuration (`backend/src/seed.js`, lines 164–200). Therefore the existing seed is not evidence that MAC-004 is complete.

### 9.5 Student-profile and account lifecycle dependency

The current schema requires each profile to reference a unique user account and an existing program; the assignment service also checks account/profile/program active state (`backend/src/schema.sql`, lines 53–60; `backend/src/assignment-service.js`, lines 95–104). The new admin UI cannot safely create profiles as standalone records. User/account provisioning needs an approved demo process, and program maintenance must be available before a profile is assignable.

### 9.6 Instructor workflow gap and unresolved assignment source

The working MVP keeps instructor processing distinct from office processing (MVP spec, lines 173–190 and 430–440). Baseline IR-001/IR-002 are required, while IR-003 is conditional and IR-I03 is unresolved (`instructor-responsibilities.md`, lines 11–23). The current route inventory has no instructor route, the current web app has no instructor dashboard, and the seed creates no instructor user account (`backend/src/app.js`, lines 56–262; `web/src/App.jsx`, lines 135–150; `backend/src/seed.js`, lines 171–189). Add the instructor account and screens as mandatory post-P3 work, but wait on IR-I03 before fixing an instructor assignment data model or source. P2's logical model mentions a simple, replaceable fictional responsibility assignment and its owner/team checklist asks for it to be agreed (`P2_Technical_Design_Package_v0.2.md`, lines 312–318 and 449–455); that is a proposal/open action, not an approved assignment decision, so it does not remove the IR-I03 gate.

### 9.7 Administrative audit and security-event gap

The schema contains processing history but no admin configuration/security event table (`backend/src/schema.sql`, lines 128–146 and full CREATE TABLE inventory); an inspected search of `backend/src/` and `web/src/` found no durable audit/security write path. The MVP has a conceptual `AuditEvent` and MSPEC-NFR-007, but leaves event categories/retention open (`CDCMS_MVP_Requirements_Specification_v0.3.md`, lines 477 and 490–510). The first-slice pilot explicitly defers login lockout and request rate limiting (`FIRST_SLICE_IMPLEMENTATION_PILOT.md`, line 90). Add the minimum configuration history to P3 by default; do not conflate it with processing history or silently introduce lockout/rate-limiting scope.

### 9.8 TD-R09 coverage limits remain

The existing snapshots preserve requirement and office identity context, but not an instructor-responsibility source or the historical validity of office-staff membership. Backfill can only use currently linked configuration, not recover earlier values that are no longer present (`P2_Technical_Design_Package_v0.2.md`, lines 163–171; `docs/change-log.md`, lines 24–33 and 46–55). These are explicit limitations, not reasons to replace the selected TD-R09 architecture with a broader versioning system in P3.

---

## 10. P3 completion criteria and handoff

P3 may be considered complete only when the team can demonstrate, with recorded evidence, all of the following using fictional data:

1. An approved System Administrator demo account can maintain the allowed academic reference data, student/account records, offices/staff assignments, requirement definitions and templates.
2. The configuration screens reject invalid or incomplete data and every protected mutation is authorized on the backend.
3. A student profile can be created only after its account and program exist, and assignment eligibility checks active account/profile/program/template/period state.
4. A configured template supports the approved basic mandatory/optional, rejection-remark and applicability settings. Classification-based applicability is absent unless separately approved.
5. Assignment generation calls the existing backend service and produces the correct student-specific records, including snapshots and duplicate/idempotent behavior.
6. Later edits to reusable configuration do not rewrite the historical context of an existing assignment; a future assignment captures the updated effective configuration.
7. Administrative configuration and assignment events are persisted according to the approved event design, without secrets or unrestricted request-body logging. If the owner explicitly defers this, the deferral and effect on NFR-007 must be recorded before P3 is claimed complete.
8. The team records positive, negative, authorization, validation, history and transaction test evidence for TS-03, TS-04 and TS-06 and the supporting MAC-004, MAC-005, MAC-007, MAC-010 and MAC-011 behavior. TS-05 remains optional.
9. Documentation reflects what was actually implemented and tested; owner-run test results are attributed correctly and not presented as tests run by the reviewer.

P3 completion does **not** mean the full MVP is complete. P4 must still implement the mandatory instructor and office processing coverage required by the working MVP. Instructor account and review/approve/reject screens remain `[MANDATORY — POST-P3]`; the instructor-to-student assignment mechanism remains `[MUST WAIT]` on IR-I03. P5/P6 and the remaining applicable MAC evidence also remain necessary.

### 10.1 Explicit non-goals for P3

- No real student records, official institution names, logos, staff identities, actual policy claims or imported institutional data.
- No full Student Information System, SIS integration, enrollment import, arbitrary applicability rule engine or unneeded subject/section model.
- No instructor assignment-source decision before IR-I03 is resolved.
- No broad cross-office visibility before RP-I06 is resolved.
- No institutional multi-role policy before RP-I03 is resolved.
- No custom permission editor while TD-R07 remains undecided.
- No unapproved configuration ownership model; System Administrator-only is a prototype boundary requiring owner approval.
- No final sign-off, final-approver queue, `CLEARED` state, certificate, request cancellation, reopening, revocation or retroactive correction/reassignment.
- No login lockout/rate-limiting implementation unless separately approved; the first-slice pilot marks both deferred.
- No new dependency or migration framework without the TD-010 trade-off analysis and a recorded decision.

---

## 11. Source review commands and reproducibility notes

The following read-only searches were used against the extracted archive root. Paths and line numbers in this proposal refer to the reviewed commit above.

```bash
# API route inventory
grep -n "app\.\(get\|post\|put\|patch\|delete\)" backend/src/app.js

# Search for admin/audit/classification/instructor physical implementation
grep -RniE 'audit_events|AuditEvent|admin/|api/admin|student_classifications|instructor_assignments|academic_year|semester' \
   backend/src web/src

# Search for proposal-local P3 subsection labels before use
grep -RniE 'P3\.[1-7]|P3-1|P3-2|P3-3|P3-4|P3-5|P3-6|P3-7' docs --include='*.md'
```

The route inventory yielded only the health, login/logout, `/api/me`, office-reviewer and student-clearance routes listed in §3. The implementation search did not find an admin CRUD route family, a dedicated admin/security event write path, a student-classification table, or an instructor-assignment model in the inspected backend/web paths. The P3 label search returned no existing matches in the archived `docs/` tree. These are scoped source-search results, not statements about files outside the archive.

---

## 12. Review outcome

**Recommended next implementation boundary:** approve P3.1's limited classroom-demo decisions; build the missing academic/reference and account/profile management foundation in dependency order; add office, requirement, template and applicability administration; expose assignment through the existing snapshot-aware service; and persist administrative configuration/assignment history using an approved redaction and transaction policy.

Do not restart or rewrite the first-slice authentication, office review, student view or TD-R09 assignment core merely to make P3 appear larger. Do not let the unresolved instructor assignment source remove the instructor workflow from the MVP: implement the instructor phase after P3, and keep the assignment mechanism separately blocked on IR-I03.

**Approval state:** Owner review required. This proposal is not an implementation authorization, baseline amendment, or new technical decision.
