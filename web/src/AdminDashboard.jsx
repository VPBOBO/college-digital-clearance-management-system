import React, { useEffect, useState } from 'react';
import { api } from './api.js';
import AdminUsersTab from './AdminUsersTab.jsx';
import AdminCatalogsTab from './AdminCatalogsTab.jsx';
import AdminTemplatesTab from './AdminTemplatesTab.jsx';
import AdminInstructorAssignmentsCard from './AdminInstructorAssignmentsCard.jsx';
import AdminBulkAssignCard from './AdminBulkAssignCard.jsx';

export default function AdminDashboard({ user, Header }) {
  const [tab, setTab] = useState('users');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const [data, setData] = useState({
    roles: [], users: [], departments: [], academicYears: [], terms: [],
    academicPeriods: [], studentClassifications: [], programs: [], offices: [],
    staffAssignments: [], studentProfiles: [], requirementDefinitions: [],
    clearanceTemplates: [], templateRequirements: [], instructorAssignments: [], clearanceRequests: [], auditEvents: []
  });

  const [trFilterTemplate, setTrFilterTemplate] = useState('');
  const [assignForm, setAssignForm] = useState({ studentProfileId: '', templateId: '' });
  const [auditFilter, setAuditFilter] = useState({ entityType: '', action: '' });

  async function loadAll(overrides = {}) {
    const ef = overrides.entityType ?? auditFilter.entityType;
    const af = overrides.action ?? auditFilter.action;
    const trf = overrides.templateId ?? trFilterTemplate;
    setBusy(true);
    setError('');
    try {
      const qs = new URLSearchParams({ limit: '100' });
      if (ef) qs.set('entityType', ef);
      if (af) qs.set('action', af);

      const [
        rolesR, usersR, deptsR, ayR, termsR, periodsR, classR, progR, offR,
        staffR, spR, rdR, ctR, trR, instR, reqsR, auditR
      ] = await Promise.all([
        api('/api/admin/roles'),
        api('/api/admin/users'),
        api('/api/admin/departments'),
        api('/api/admin/academic-years'),
        api('/api/admin/terms'),
        api('/api/admin/academic-periods'),
        api('/api/admin/student-classifications'),
        api('/api/admin/programs'),
        api('/api/admin/offices'),
        api('/api/admin/office-staff-assignments'),
        api('/api/admin/student-profiles'),
        api('/api/admin/requirement-definitions'),
        api('/api/admin/clearance-templates'),
        api(`/api/admin/template-requirements${trf ? `?templateId=${encodeURIComponent(trf)}` : ''}`),
        api('/api/admin/instructor-assignments'),
        api('/api/admin/clearance-requests'),
        api(`/api/admin/audit-events?${qs.toString()}`)
      ]);

      setData({
        roles: rolesR.roles ?? [],
        users: usersR.users ?? [],
        departments: deptsR.departments ?? [],
        academicYears: ayR.academicYears ?? [],
        terms: termsR.terms ?? [],
        academicPeriods: periodsR.academicPeriods ?? [],
        studentClassifications: classR.studentClassifications ?? [],
        programs: progR.programs ?? [],
        offices: offR.offices ?? [],
        staffAssignments: staffR.assignments ?? [],
        studentProfiles: spR.studentProfiles ?? [],
        requirementDefinitions: rdR.requirementDefinitions ?? [],
        clearanceTemplates: ctR.clearanceTemplates ?? [],
        templateRequirements: trR.templateRequirements ?? [],
        instructorAssignments: instR.instructorAssignments ?? [],
        clearanceRequests: reqsR.clearanceRequests ?? [],
        auditEvents: auditR.auditEvents ?? []
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => { loadAll(); }, []);

  async function onChanged(msg) {
    setError('');
    setMessage(msg);
    await loadAll();
  }

  async function submitAssignment(e) {
    e.preventDefault();
    setBusy(true); setError(''); setMessage('');
    try {
      const res = await api('/api/admin/clearance-assignments', {
        method: 'POST',
        body: JSON.stringify({
          studentProfileId: Number(assignForm.studentProfileId),
          templateId: Number(assignForm.templateId)
        })
      });
      await onChanged(
        res.created
          ? `Assigned clearance request #${res.requestId} (${res.assignedRequirementCount} requirement(s) snapshotted).`
          : `Existing clearance request #${res.requestId} already assigned (idempotent).`
      );
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  return (
    <>
      <Header
        user={user}
        roleBadge="System Administrator"
        onLogout={async () => { await api('/api/auth/logout', { method: 'POST' }); window.location.reload(); }}
      />
      <main className="page-wrap admin-wrap">
        <div className="page-heading">
          <div>
            <p className="eyebrow">SYSTEM ADMINISTRATION · P3 PORTAL</p>
            <h1>System Admin Workspace</h1>
            <p className="muted">Configure catalogs, users, templates, and clearance assignments. Changes snapshot into new assignments without altering historical records.</p>
          </div>
          <button className="secondary" onClick={() => loadAll()} disabled={busy}>Refresh all</button>
        </div>

        <nav className="admin-tabs" aria-label="Admin sections">
          <button type="button" className={tab === 'users' ? 'tab-btn active' : 'tab-btn'} onClick={() => setTab('users')}>Users &amp; Profiles</button>
          <button type="button" className={tab === 'catalogs' ? 'tab-btn active' : 'tab-btn'} onClick={() => setTab('catalogs')}>Academic &amp; Office Catalogs</button>
          <button type="button" className={tab === 'templates' ? 'tab-btn active' : 'tab-btn'} onClick={() => setTab('templates')}>Requirements &amp; Templates</button>
          <button type="button" className={tab === 'assignments' ? 'tab-btn active' : 'tab-btn'} onClick={() => setTab('assignments')}>Clearance Assignment</button>
          <button type="button" className={tab === 'audit' ? 'tab-btn active' : 'tab-btn'} onClick={() => setTab('audit')}>Audit Log</button>
        </nav>

        {message && <div className="notice success">{message}</div>}
        {error && <div className="notice error">{error}</div>}
        {busy && <p className="muted">Syncing with CDCMS API…</p>}

        {tab === 'users' && (
          <AdminUsersTab user={user} data={data} onChanged={onChanged} onError={setError} />
        )}

        {tab === 'catalogs' && (
          <AdminCatalogsTab data={data} onChanged={onChanged} onError={setError} />
        )}

        {tab === 'templates' && (
          <AdminTemplatesTab
            data={data}
            trFilterTemplate={trFilterTemplate}
            onFilterTemplate={(val) => { setTrFilterTemplate(val); loadAll({ templateId: val }); }}
            onChanged={onChanged}
            onError={setError}
          />
        )}

        {tab === 'assignments' && (
          <div className="admin-stack">
            <AdminBulkAssignCard data={data} onChanged={onChanged} onError={setError} />
            <AdminInstructorAssignmentsCard data={data} onChanged={onChanged} onError={setError} />

            <section className="admin-card">
              <div className="admin-card-head">
                <h3>Assign Clearance Template to Student</h3>
              </div>
              <form className="inline-form" onSubmit={submitAssignment}>
                <select value={assignForm.studentProfileId} onChange={(e) => setAssignForm({ ...assignForm, studentProfileId: e.target.value })} required>
                  <option value="">Select student profile…</option>
                  {data.studentProfiles.map((sp) => (
                    <option key={sp.id} value={sp.id}>{sp.student_number} — {sp.full_name} ({sp.program_code})</option>
                  ))}
                </select>
                <select value={assignForm.templateId} onChange={(e) => setAssignForm({ ...assignForm, templateId: e.target.value })} required>
                  <option value="">Select clearance template…</option>
                  {data.clearanceTemplates.map((ct) => (
                    <option key={ct.id} value={ct.id}>{ct.code} — {ct.name} ({ct.academic_period_code})</option>
                  ))}
                </select>
                <button className="primary compact" disabled={busy}>Assign clearance</button>
              </form>
            </section>

            <section className="admin-card">
              <div className="admin-card-head">
                <h3>Clearance Requests Overview</h3>
                <span className="pill-count">{data.clearanceRequests.length}</span>
              </div>
              <div className="table-scroll">
                <table className="admin-table">
                  <thead><tr><th>Request</th><th>Student</th><th>Program (Snapshot)</th><th>Template &amp; Period (Snapshot)</th><th>Progress</th></tr></thead>
                  <tbody>
                    {data.clearanceRequests.map((cr) => (
                      <tr key={cr.id}>
                        <td><code>#{cr.id}</code></td>
                        <td>{cr.student_name} <code>({cr.student_number})</code></td>
                        <td>{cr.student_program_code_snapshot} — {cr.student_program_name_snapshot}</td>
                        <td>{cr.template_code_snapshot} · {cr.academic_period_label_snapshot}</td>
                        <td>{cr.approved_count} approved / {cr.pending_count} pending / {cr.rejected_count} action required ({cr.requirement_count} total)</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {tab === 'audit' && (
          <section className="admin-card">
            <div className="admin-card-head">
              <h3>Immutable Admin Configuration Audit Log</h3>
              <div className="inline-filters">
                <input
                  placeholder="Entity type (e.g. user)"
                  value={auditFilter.entityType}
                  onChange={(e) => { setAuditFilter({ ...auditFilter, entityType: e.target.value }); loadAll({ entityType: e.target.value }); }}
                />
                <select
                  value={auditFilter.action}
                  onChange={(e) => { setAuditFilter({ ...auditFilter, action: e.target.value }); loadAll({ action: e.target.value }); }}
                >
                  <option value="">All actions</option>
                  <option value="CREATE">CREATE</option>
                  <option value="UPDATE">UPDATE</option>
                  <option value="DEACTIVATE">DEACTIVATE</option>
                  <option value="ASSIGN_CLEARANCE">ASSIGN_CLEARANCE</option>
                </select>
              </div>
            </div>
            <div className="table-scroll">
              <table className="admin-table">
                <thead><tr><th>Time</th><th>Actor</th><th>Action</th><th>Entity</th><th>Details</th></tr></thead>
                <tbody>
                  {data.auditEvents.map((ev) => (
                    <tr key={ev.id}>
                      <td><small>{new Date(ev.created_at).toLocaleString()}</small></td>
                      <td>{ev.actor_display_name} <code>({ev.actor_username})</code></td>
                      <td><span className="status pending">{ev.action}</span></td>
                      <td><code>{ev.entity_type}</code> #{ev.entity_id ?? '—'}</td>
                      <td><code className="audit-json">{JSON.stringify({ changed: ev.changed_fields, after: ev.safe_after })}</code></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </main>
    </>
  );
}
