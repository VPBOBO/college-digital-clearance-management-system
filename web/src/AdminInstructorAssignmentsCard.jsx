import React, { useMemo, useState } from 'react';
import { api } from './api.js';

export default function AdminInstructorAssignmentsCard({ data, onChanged, onError }) {
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    instructorUserId: '',
    studentProfileId: '',
    academicPeriodId: '',
    assignmentCode: '',
    assignmentLabel: '',
    instructions: '',
    isMandatory: true,
    remarkRequiredOnReject: 'OPTIONAL'
  });

  const instructors = useMemo(() => {
    const list = data.users ?? [];
    return list.filter((u) => {
      if (!u.is_active) return false;
      const roles = Array.isArray(u.roles) ? u.roles : [];
      return roles.some((r) => (typeof r === 'string' ? r : r?.name) === 'Instructor / Faculty Member');
    });
  }, [data.users]);

  async function handleCreate(e) {
    e.preventDefault();
    setBusy(true);
    onError('');
    try {
      await api('/api/admin/instructor-assignments', {
        method: 'POST',
        body: JSON.stringify({
          instructorUserId: Number(form.instructorUserId),
          studentProfileId: Number(form.studentProfileId),
          academicPeriodId: Number(form.academicPeriodId),
          assignmentCode: form.assignmentCode,
          assignmentLabel: form.assignmentLabel,
          instructions: form.instructions || null,
          isMandatory: form.isMandatory,
          remarkRequiredOnReject: form.remarkRequiredOnReject
        })
      });
      setForm({
        instructorUserId: '',
        studentProfileId: '',
        academicPeriodId: '',
        assignmentCode: '',
        assignmentLabel: '',
        instructions: '',
        isMandatory: true,
        remarkRequiredOnReject: 'OPTIONAL'
      });
      await onChanged('Instructor-to-student assignment created.');
    } catch (err) {
      onError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function toggleActive(item) {
    setBusy(true);
    onError('');
    try {
      if (item.is_active) {
        await api(`/api/admin/instructor-assignments/${item.id}/deactivate`, { method: 'POST' });
        await onChanged(`Deactivated instructor assignment ${item.assignment_code}.`);
      } else {
        await api(`/api/admin/instructor-assignments/${item.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ isActive: true })
        });
        await onChanged(`Reactivated instructor assignment ${item.assignment_code}.`);
      }
    } catch (err) {
      onError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="admin-card">
      <div className="admin-card-head">
        <div>
          <h3>Instructor-to-Student Assignments (P4 Demo Boundary)</h3>
          <p className="muted small-text">
            Configures which students each instructor clears for an academic period before generating clearance requests.
          </p>
        </div>
        <span className="pill-count">{(data.instructorAssignments ?? []).length}</span>
      </div>

      <form className="inline-form" onSubmit={handleCreate}>
        <select
          value={form.instructorUserId}
          onChange={(e) => setForm({ ...form, instructorUserId: e.target.value })}
          required
        >
          <option value="">Select instructor…</option>
          {instructors.map((u) => (
            <option key={u.id} value={u.id}>{u.display_name} ({u.username})</option>
          ))}
        </select>

        <select
          value={form.studentProfileId}
          onChange={(e) => setForm({ ...form, studentProfileId: e.target.value })}
          required
        >
          <option value="">Select student…</option>
          {(data.studentProfiles ?? []).filter((sp) => sp.is_active).map((sp) => (
            <option key={sp.id} value={sp.id}>{sp.student_number} — {sp.full_name}</option>
          ))}
        </select>

        <select
          value={form.academicPeriodId}
          onChange={(e) => setForm({ ...form, academicPeriodId: e.target.value })}
          required
        >
          <option value="">Select academic period…</option>
          {(data.academicPeriods ?? []).filter((ap) => ap.is_active).map((ap) => (
            <option key={ap.id} value={ap.id}>{ap.code} — {ap.label}</option>
          ))}
        </select>

        <input
          placeholder="Code (e.g. INST-CS101)"
          value={form.assignmentCode}
          onChange={(e) => setForm({ ...form, assignmentCode: e.target.value })}
          required
        />
        <input
          placeholder="Requirement label"
          value={form.assignmentLabel}
          onChange={(e) => setForm({ ...form, assignmentLabel: e.target.value })}
          required
        />
        <input
          placeholder="Instructions (optional)"
          value={form.instructions}
          onChange={(e) => setForm({ ...form, instructions: e.target.value })}
        />

        <select
          value={form.isMandatory ? 'true' : 'false'}
          onChange={(e) => setForm({ ...form, isMandatory: e.target.value === 'true' })}
        >
          <option value="true">Mandatory</option>
          <option value="false">Optional</option>
        </select>

        <select
          value={form.remarkRequiredOnReject}
          onChange={(e) => setForm({ ...form, remarkRequiredOnReject: e.target.value })}
        >
          <option value="REQUIRED">Reject remark: REQUIRED</option>
          <option value="OPTIONAL">Reject remark: OPTIONAL</option>
          <option value="UNSPECIFIED">Reject remark: UNSPECIFIED</option>
        </select>

        <button className="primary compact" disabled={busy}>Add instructor assignment</button>
      </form>

      <div className="table-scroll">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Instructor</th>
              <th>Student</th>
              <th>Period</th>
              <th>Code &amp; Label</th>
              <th>Rules</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {(data.instructorAssignments ?? []).map((item) => (
              <tr key={item.id}>
                <td>{item.instructor_name} <code>({item.instructor_username})</code></td>
                <td>{item.student_name} <code>({item.student_number})</code></td>
                <td>{item.academic_period_code}</td>
                <td>
                  <code>{item.assignment_code}</code> — {item.assignment_label}
                  {item.instructions && <div><small className="muted">{item.instructions}</small></div>}
                </td>
                <td>{item.is_mandatory ? 'Mandatory' : 'Optional'} · Reject: {item.remark_required_on_reject}</td>
                <td><span className={`status ${item.is_active ? 'approved' : 'rejected'}`}>{item.is_active ? 'Active' : 'Inactive'}</span></td>
                <td>
                  <button
                    type="button"
                    className="secondary compact"
                    disabled={busy}
                    onClick={() => toggleActive(item)}
                  >
                    {item.is_active ? 'Deactivate' : 'Reactivate'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
