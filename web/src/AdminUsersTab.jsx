import React, { useMemo, useState } from 'react';
import { api } from './api.js';
import AdminStudentImportCard from './AdminStudentImportCard.jsx';

export default function AdminUsersTab({ user, data, onChanged, onError }) {
  const [busy, setBusy] = useState(false);
  const [uForm, setUForm] = useState({ username: '', displayName: '', password: '', roleName: 'Student' });
  const [editUserId, setEditUserId] = useState(null);
  const [editUser, setEditUser] = useState({ displayName: '', roleName: '', password: '' });
  const [staffForm, setStaffForm] = useState({ userId: '', officeId: '' });
  const [spForm, setSpForm] = useState({ userId: '', studentNumber: '', fullName: '', programId: '', classificationId: '', yearLevel: '', contactNumber: '' });
  const [editSpId, setEditSpId] = useState(null);
  const [editSp, setEditSp] = useState({ studentNumber: '', fullName: '', programId: '', classificationId: '', yearLevel: '', contactNumber: '' });

  // Filters: User Accounts
  const [uSearch, setUSearch] = useState('');
  const [uRole, setURole] = useState('');
  const [uStatus, setUStatus] = useState('');

  // Filters: Office Staff Assignments
  const [staffSearch, setStaffSearch] = useState('');
  const [staffOffice, setStaffOffice] = useState('');
  const [staffStatus, setStaffStatus] = useState('');

  // Filters: Student Profiles
  const [spSearch, setSpSearch] = useState('');
  const [spProgram, setSpProgram] = useState('');
  const [spYear, setSpYear] = useState('');
  const [spStatus, setSpStatus] = useState('');

  async function run(fn, msg) {
    setBusy(true);
    try { await fn(); await onChanged(msg); }
    catch (err) { onError(err.message); }
    finally { setBusy(false); }
  }

  const filteredUsers = useMemo(() => {
    const q = uSearch.trim().toLowerCase();
    return data.users.filter((u) => {
      if (uRole && !(u.roles ?? []).includes(uRole)) return false;
      if (uStatus === 'active' && !u.is_active) return false;
      if (uStatus === 'inactive' && u.is_active) return false;
      if (!q) return true;
      return `${u.id} ${u.username} ${u.display_name} ${(u.roles ?? []).join(' ')}`.toLowerCase().includes(q);
    });
  }, [data.users, uSearch, uRole, uStatus]);

  const filteredStaff = useMemo(() => {
    const q = staffSearch.trim().toLowerCase();
    return data.staffAssignments.filter((a) => {
      if (staffOffice && String(a.office_id) !== staffOffice) return false;
      if (staffStatus === 'active' && !a.is_active) return false;
      if (staffStatus === 'inactive' && a.is_active) return false;
      if (!q) return true;
      return `${a.username} ${a.display_name} ${a.office_code} ${a.office_name}`.toLowerCase().includes(q);
    });
  }, [data.staffAssignments, staffSearch, staffOffice, staffStatus]);

  const yearLevels = useMemo(() => {
    const set = new Set(data.studentProfiles.map((sp) => (sp.year_level || '').trim()).filter(Boolean));
    return [...set].sort();
  }, [data.studentProfiles]);

  const filteredProfiles = useMemo(() => {
    const q = spSearch.trim().toLowerCase();
    return data.studentProfiles.filter((sp) => {
      if (spProgram && String(sp.program_id) !== spProgram) return false;
      if (spYear && (sp.year_level || '').trim() !== spYear) return false;
      if (spStatus === 'active' && !sp.is_active) return false;
      if (spStatus === 'inactive' && sp.is_active) return false;
      if (!q) return true;
      return `${sp.student_number} ${sp.full_name} ${sp.username} ${sp.program_code} ${sp.contact_number || ''}`.toLowerCase().includes(q);
    });
  }, [data.studentProfiles, spSearch, spProgram, spYear, spStatus]);

  const hasUserFilter = Boolean(uSearch || uRole || uStatus);
  const hasStaffFilter = Boolean(staffSearch || staffOffice || staffStatus);
  const hasSpFilter = Boolean(spSearch || spProgram || spYear || spStatus);

  return (
    <div className="admin-stack">
      <AdminStudentImportCard data={data} onChanged={onChanged} onError={onError} />

      <section className="admin-card">
        <div className="admin-card-head">
          <h3>User Accounts</h3>
          <span className="pill-count">
            {hasUserFilter ? `${filteredUsers.length} / ${data.users.length}` : data.users.length}
          </span>
        </div>
        <form className="inline-form" onSubmit={(e) => {
          e.preventDefault();
          run(async () => {
            await api('/api/admin/users', { method: 'POST', body: JSON.stringify(uForm) });
            setUForm({ username: '', displayName: '', password: '', roleName: uForm.roleName });
          }, 'User account created.');
        }}>
          <input placeholder="Username" value={uForm.username} onChange={(e) => setUForm({ ...uForm, username: e.target.value })} required />
          <input placeholder="Display name" value={uForm.displayName} onChange={(e) => setUForm({ ...uForm, displayName: e.target.value })} required />
          <input type="password" placeholder="Password (min 8 chars)" value={uForm.password} onChange={(e) => setUForm({ ...uForm, password: e.target.value })} required />
          <select value={uForm.roleName} onChange={(e) => setUForm({ ...uForm, roleName: e.target.value })}>
            {data.roles.map((r) => <option key={r.id ?? r.name} value={r.name}>{r.name}</option>)}
          </select>
          <button className="primary compact" disabled={busy}>Create user</button>
        </form>

        <div className="inline-form" style={{ marginTop: 8, marginBottom: 10 }}>
          <input
            type="search"
            placeholder="Search username or display name…"
            value={uSearch}
            onChange={(e) => setUSearch(e.target.value)}
            aria-label="Search user accounts"
          />
          <select value={uRole} onChange={(e) => setURole(e.target.value)} aria-label="Filter users by role">
            <option value="">All roles</option>
            {data.roles.map((r) => <option key={r.id ?? r.name} value={r.name}>{r.name}</option>)}
          </select>
          <select value={uStatus} onChange={(e) => setUStatus(e.target.value)} aria-label="Filter users by status">
            <option value="">All statuses</option>
            <option value="active">Active only</option>
            <option value="inactive">Inactive only</option>
          </select>
          {hasUserFilter && (
            <button type="button" className="secondary compact" onClick={() => { setUSearch(''); setURole(''); setUStatus(''); }}>
              Clear
            </button>
          )}
        </div>

        <div className="table-scroll">
          <table className="admin-table">
            <thead>
              <tr><th>ID</th><th>Username</th><th>Display Name</th><th>Roles</th><th>Status</th><th>Actions</th></tr>
            </thead>
            <tbody>
              {filteredUsers.map((u) => (
                <tr key={u.id}>
                  <td>{u.id}</td>
                  <td><code>{u.username}</code></td>
                  <td>
                    {editUserId === u.id
                      ? <input value={editUser.displayName} onChange={(e) => setEditUser({ ...editUser, displayName: e.target.value })} />
                      : u.display_name}
                  </td>
                  <td>
                    {editUserId === u.id ? (
                      <select value={editUser.roleName} onChange={(e) => setEditUser({ ...editUser, roleName: e.target.value })}>
                        <option value="">Keep roles</option>
                        {data.roles.map((r) => <option key={r.name} value={r.name}>{r.name}</option>)}
                      </select>
                    ) : ((u.roles ?? []).join(', ') || <span className="muted">None</span>)}
                  </td>
                  <td><span className={`status ${u.is_active ? 'approved' : 'inactive'}`}>{u.is_active ? 'Active' : 'Inactive'}</span></td>
                  <td className="actions-cell">
                    {editUserId === u.id ? (
                      <>
                        <input type="password" placeholder="New pass (opt)" value={editUser.password} onChange={(e) => setEditUser({ ...editUser, password: e.target.value })} />
                        <button type="button" className="approve compact" disabled={busy} onClick={() => run(async () => {
                          const payload = { displayName: editUser.displayName };
                          if (editUser.roleName) payload.roleName = editUser.roleName;
                          if (editUser.password) payload.password = editUser.password;
                          await api(`/api/admin/users/${u.id}`, { method: 'PATCH', body: JSON.stringify(payload) });
                          setEditUserId(null);
                        }, 'User updated.')}>Save</button>
                        <button type="button" className="secondary compact" onClick={() => setEditUserId(null)}>Cancel</button>
                      </>
                    ) : (
                      <>
                        <button type="button" className="secondary compact" onClick={() => {
                          setEditUserId(u.id);
                          setEditUser({ displayName: u.display_name, roleName: u.roles?.[0] ?? '', password: '' });
                        }}>Edit</button>
                        {Number(u.id) !== Number(user.id) && (
                          <button type="button" className={u.is_active ? 'danger compact' : 'approve compact'} disabled={busy} onClick={() => run(async () => {
                            if (u.is_active) await api(`/api/admin/users/${u.id}/deactivate`, { method: 'POST' });
                            else await api(`/api/admin/users/${u.id}`, { method: 'PATCH', body: JSON.stringify({ isActive: true }) });
                          }, `Account ${u.username} ${u.is_active ? 'deactivated' : 'reactivated'}.`)}>
                            {u.is_active ? 'Deactivate' : 'Reactivate'}
                          </button>
                        )}
                      </>
                    )}
                  </td>
                </tr>
              ))}
              {filteredUsers.length === 0 && (
                <tr><td colSpan={6} className="muted">No user accounts match the current filters.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <div className="admin-grid-2">
        <section className="admin-card">
          <div className="admin-card-head">
            <h3>Office Staff Assignments</h3>
            <span className="pill-count">
              {hasStaffFilter ? `${filteredStaff.length} / ${data.staffAssignments.length}` : data.staffAssignments.length}
            </span>
          </div>
          <form className="inline-form" onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              await api('/api/admin/office-staff-assignments', {
                method: 'POST',
                body: JSON.stringify({ userId: Number(staffForm.userId), officeId: Number(staffForm.officeId) })
              });
              setStaffForm({ userId: '', officeId: '' });
            }, 'Office staff assignment created.');
          }}>
            <select value={staffForm.userId} onChange={(e) => setStaffForm({ ...staffForm, userId: e.target.value })} required>
              <option value="">Select user…</option>
              {data.users.map((u) => <option key={u.id} value={u.id}>{u.username} ({u.display_name})</option>)}
            </select>
            <select value={staffForm.officeId} onChange={(e) => setStaffForm({ ...staffForm, officeId: e.target.value })} required>
              <option value="">Select office…</option>
              {data.offices.map((o) => <option key={o.id} value={o.id}>{o.code} — {o.name}</option>)}
            </select>
            <button className="primary compact" disabled={busy}>Assign</button>
          </form>

          <div className="inline-form" style={{ marginTop: 8, marginBottom: 10 }}>
            <input
              type="search"
              placeholder="Search staff or office…"
              value={staffSearch}
              onChange={(e) => setStaffSearch(e.target.value)}
              aria-label="Search office staff assignments"
            />
            <select value={staffOffice} onChange={(e) => setStaffOffice(e.target.value)} aria-label="Filter assignments by office">
              <option value="">All offices</option>
              {data.offices.map((o) => <option key={o.id} value={o.id}>{o.code} — {o.name}</option>)}
            </select>
            <select value={staffStatus} onChange={(e) => setStaffStatus(e.target.value)} aria-label="Filter assignments by status">
              <option value="">All statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
            {hasStaffFilter && (
              <button type="button" className="secondary compact" onClick={() => { setStaffSearch(''); setStaffOffice(''); setStaffStatus(''); }}>
                Clear
              </button>
            )}
          </div>

          <div className="table-scroll">
            <table className="admin-table">
              <thead><tr><th>Staff</th><th>Office</th><th>Status</th><th>Action</th></tr></thead>
              <tbody>
                {filteredStaff.map((a) => (
                  <tr key={a.id}>
                    <td>{a.display_name} <code>({a.username})</code></td>
                    <td>{a.office_code} — {a.office_name}</td>
                    <td><span className={`status ${a.is_active ? 'approved' : 'inactive'}`}>{a.is_active ? 'Active' : 'Inactive'}</span></td>
                    <td>
                      <button type="button" className={a.is_active ? 'danger compact' : 'approve compact'} disabled={busy} onClick={() => run(async () => {
                        if (a.is_active) await api(`/api/admin/office-staff-assignments/${a.id}/deactivate`, { method: 'POST' });
                        else await api(`/api/admin/office-staff-assignments/${a.id}`, { method: 'PATCH', body: JSON.stringify({ isActive: true }) });
                      }, 'Staff assignment updated.')}>
                        {a.is_active ? 'Deactivate' : 'Reactivate'}
                      </button>
                    </td>
                  </tr>
                ))}
                {filteredStaff.length === 0 && (
                  <tr><td colSpan={4} className="muted">No staff assignments match the current filters.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="admin-card">
          <div className="admin-card-head">
            <h3>Student Profiles</h3>
            <span className="pill-count">
              {hasSpFilter ? `${filteredProfiles.length} / ${data.studentProfiles.length}` : data.studentProfiles.length}
            </span>
          </div>
          <form className="inline-form" onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              await api('/api/admin/student-profiles', {
                method: 'POST',
                body: JSON.stringify({
                  userId: Number(spForm.userId),
                  studentNumber: spForm.studentNumber,
                  fullName: spForm.fullName,
                  programId: Number(spForm.programId),
                  classificationId: spForm.classificationId ? Number(spForm.classificationId) : null,
                  yearLevel: spForm.yearLevel || null,
                  contactNumber: spForm.contactNumber || null
                })
              });
              setSpForm({ userId: '', studentNumber: '', fullName: '', programId: '', classificationId: '', yearLevel: '', contactNumber: '' });
            }, 'Student profile created.');
          }}>
            <select value={spForm.userId} onChange={(e) => setSpForm({ ...spForm, userId: e.target.value })} required>
              <option value="">Student account…</option>
              {data.users.map((u) => <option key={u.id} value={u.id}>{u.username} ({u.display_name})</option>)}
            </select>
            <input placeholder="Student #" value={spForm.studentNumber} onChange={(e) => setSpForm({ ...spForm, studentNumber: e.target.value })} required />
            <input placeholder="Full name" value={spForm.fullName} onChange={(e) => setSpForm({ ...spForm, fullName: e.target.value })} required />
            <select value={spForm.programId} onChange={(e) => setSpForm({ ...spForm, programId: e.target.value })} required>
              <option value="">Program…</option>
              {data.programs.map((p) => <option key={p.id} value={p.id}>{p.code} — {p.name}</option>)}
            </select>
            <select value={spForm.classificationId} onChange={(e) => setSpForm({ ...spForm, classificationId: e.target.value })}>
              <option value="">Classification (opt)</option>
              {data.studentClassifications.map((c) => <option key={c.id} value={c.id}>{c.code} — {c.label}</option>)}
            </select>
            <input placeholder="Year level (e.g. 3rd Year)" value={spForm.yearLevel} onChange={(e) => setSpForm({ ...spForm, yearLevel: e.target.value })} />
            <input placeholder="Contact no. (opt)" value={spForm.contactNumber} onChange={(e) => setSpForm({ ...spForm, contactNumber: e.target.value })} />
            <button className="primary compact" disabled={busy}>Add profile</button>
          </form>

          <div className="inline-form" style={{ marginTop: 8, marginBottom: 10 }}>
            <input
              type="search"
              placeholder="Search student #, name, or username…"
              value={spSearch}
              onChange={(e) => setSpSearch(e.target.value)}
              aria-label="Search student profiles"
            />
            <select value={spProgram} onChange={(e) => setSpProgram(e.target.value)} aria-label="Filter student profiles by program">
              <option value="">All programs</option>
              {data.programs.map((p) => <option key={p.id} value={p.id}>{p.code}</option>)}
            </select>
            <select value={spYear} onChange={(e) => setSpYear(e.target.value)} aria-label="Filter student profiles by year level">
              <option value="">All years</option>
              {yearLevels.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
            <select value={spStatus} onChange={(e) => setSpStatus(e.target.value)} aria-label="Filter student profiles by status">
              <option value="">All statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
            {hasSpFilter && (
              <button type="button" className="secondary compact" onClick={() => { setSpSearch(''); setSpProgram(''); setSpYear(''); setSpStatus(''); }}>
                Clear
              </button>
            )}
          </div>

          <div className="table-scroll">
            <table className="admin-table">
              <thead><tr><th>Student #</th><th>Name</th><th>Program</th><th>Year Level</th><th>Contact No.</th><th>Status</th><th>Action</th></tr></thead>
              <tbody>
                {filteredProfiles.map((sp) => (
                  <tr key={sp.id}>
                    <td>
                      {editSpId === sp.id
                        ? <input value={editSp.studentNumber} onChange={(e) => setEditSp({ ...editSp, studentNumber: e.target.value })} />
                        : <code>{sp.student_number}</code>}
                    </td>
                    <td>
                      {editSpId === sp.id
                        ? <input value={editSp.fullName} onChange={(e) => setEditSp({ ...editSp, fullName: e.target.value })} />
                        : <>{sp.full_name} <small className="muted">({sp.username})</small></>}
                    </td>
                    <td>
                      {editSpId === sp.id ? (
                        <select value={editSp.programId} onChange={(e) => setEditSp({ ...editSp, programId: e.target.value })}>
                          {data.programs.map((p) => <option key={p.id} value={p.id}>{p.code} — {p.name}</option>)}
                        </select>
                      ) : `${sp.program_code} — ${sp.program_name}`}
                    </td>
                    <td>
                      {editSpId === sp.id
                        ? <input placeholder="Year level" value={editSp.yearLevel} onChange={(e) => setEditSp({ ...editSp, yearLevel: e.target.value })} />
                        : (sp.year_level || <span className="muted">—</span>)}
                    </td>
                    <td>
                      {editSpId === sp.id
                        ? <input placeholder="Contact no." value={editSp.contactNumber} onChange={(e) => setEditSp({ ...editSp, contactNumber: e.target.value })} />
                        : (sp.contact_number || <span className="muted">—</span>)}
                    </td>
                    <td><span className={`status ${sp.is_active ? 'approved' : 'inactive'}`}>{sp.is_active ? 'Active' : 'Inactive'}</span></td>
                    <td className="actions-cell">
                      {editSpId === sp.id ? (
                        <>
                          <button type="button" className="approve compact" disabled={busy} onClick={() => run(async () => {
                            await api(`/api/admin/student-profiles/${sp.id}`, {
                              method: 'PATCH',
                              body: JSON.stringify({
                                studentNumber: editSp.studentNumber,
                                fullName: editSp.fullName,
                                programId: Number(editSp.programId),
                                classificationId: editSp.classificationId ? Number(editSp.classificationId) : null,
                                yearLevel: editSp.yearLevel || null,
                                contactNumber: editSp.contactNumber || null
                              })
                            });
                            setEditSpId(null);
                          }, 'Student profile updated.')}>Save</button>
                          <button type="button" className="secondary compact" onClick={() => setEditSpId(null)}>Cancel</button>
                        </>
                      ) : (
                        <>
                          <button type="button" className="secondary compact" onClick={() => {
                            setEditSpId(sp.id);
                            setEditSp({
                              studentNumber: sp.student_number,
                              fullName: sp.full_name,
                              programId: String(sp.program_id),
                              classificationId: sp.classification_id ? String(sp.classification_id) : '',
                              yearLevel: sp.year_level ?? '',
                              contactNumber: sp.contact_number ?? ''
                            });
                          }}>Edit</button>
                          <button type="button" className={sp.is_active ? 'danger compact' : 'approve compact'} disabled={busy} onClick={() => run(async () => {
                            if (sp.is_active) await api(`/api/admin/student-profiles/${sp.id}/deactivate`, { method: 'POST' });
                            else await api(`/api/admin/student-profiles/${sp.id}`, { method: 'PATCH', body: JSON.stringify({ isActive: true }) });
                          }, 'Student profile updated.')}>
                            {sp.is_active ? 'Deactivate' : 'Reactivate'}
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
                {filteredProfiles.length === 0 && (
                  <tr><td colSpan={7} className="muted">No student profiles match the current filters.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
