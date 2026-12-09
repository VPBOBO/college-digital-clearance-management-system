import React, { useState } from 'react';
import { api } from './api.js';

function SimpleCatalogCard({ title, endpoint, itemKey, textField, textLabel, items, onChanged, onError }) {
  const [code, setCode] = useState('');
  const [textVal, setTextVal] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [editCode, setEditCode] = useState('');
  const [editText, setEditText] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleCreate(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await api(endpoint, { method: 'POST', body: JSON.stringify({ code, [textField]: textVal }) });
      setCode('');
      setTextVal('');
      await onChanged(`${title.replace(/s$/, '')} created.`);
    } catch (err) {
      onError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function startEdit(row) {
    setEditingId(row.id);
    setEditCode(row.code);
    setEditText(row[textField]);
  }

  async function saveEdit(id) {
    setBusy(true);
    try {
      await api(`${endpoint}/${id}`, { method: 'PATCH', body: JSON.stringify({ code: editCode, [textField]: editText }) });
      setEditingId(null);
      await onChanged(`${title.replace(/s$/, '')} updated.`);
    } catch (err) {
      onError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function toggleActive(row) {
    setBusy(true);
    try {
      if (row.is_active) {
        await api(`${endpoint}/${row.id}/deactivate`, { method: 'POST' });
        await onChanged(`${row.code} deactivated.`);
      } else {
        await api(`${endpoint}/${row.id}`, { method: 'PATCH', body: JSON.stringify({ isActive: true }) });
        await onChanged(`${row.code} reactivated.`);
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
        <h3>{title}</h3>
        <span className="pill-count">{items.length}</span>
      </div>
      <form className="inline-form" onSubmit={handleCreate}>
        <input placeholder="Code (e.g. CODE-1)" value={code} onChange={(e) => setCode(e.target.value)} required />
        <input placeholder={textLabel} value={textVal} onChange={(e) => setTextVal(e.target.value)} required />
        <button className="primary compact" disabled={busy}>Add</button>
      </form>
      <div className="table-scroll">
        <table className="admin-table">
          <thead>
            <tr><th>Code</th><th>{textLabel}</th><th>Status</th><th>Actions</th></tr>
          </thead>
          <tbody>
            {items.map((row) => (
              <tr key={row.id}>
                <td>
                  {editingId === row.id
                    ? <input value={editCode} onChange={(e) => setEditCode(e.target.value)} />
                    : <code>{row.code}</code>}
                </td>
                <td>
                  {editingId === row.id
                    ? <input value={editText} onChange={(e) => setEditText(e.target.value)} />
                    : row[textField]}
                </td>
                <td><span className={`status ${row.is_active ? 'approved' : 'inactive'}`}>{row.is_active ? 'Active' : 'Inactive'}</span></td>
                <td className="actions-cell">
                  {editingId === row.id ? (
                    <>
                      <button type="button" className="approve compact" disabled={busy} onClick={() => saveEdit(row.id)}>Save</button>
                      <button type="button" className="secondary compact" onClick={() => setEditingId(null)}>Cancel</button>
                    </>
                  ) : (
                    <>
                      <button type="button" className="secondary compact" disabled={busy} onClick={() => startEdit(row)}>Edit</button>
                      <button type="button" className={row.is_active ? 'danger compact' : 'approve compact'} disabled={busy} onClick={() => toggleActive(row)}>
                        {row.is_active ? 'Deactivate' : 'Reactivate'}
                      </button>
                    </>
                  )}
                </td>
              </tr>
            ))}
            {items.length === 0 && <tr><td colSpan="4" className="muted">No records yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export default function AdminCatalogsTab({ data, onChanged, onError }) {
  const [progCode, setProgCode] = useState('');
  const [progName, setProgName] = useState('');
  const [progDeptId, setProgDeptId] = useState('');
  const [editProgId, setEditProgId] = useState(null);
  const [editProg, setEditProg] = useState({ code: '', name: '', departmentId: '' });

  const [termCode, setTermCode] = useState('');
  const [termLabel, setTermLabel] = useState('');
  const [termYearId, setTermYearId] = useState('');
  const [editTermId, setEditTermId] = useState(null);
  const [editTerm, setEditTerm] = useState({ code: '', label: '', academicYearId: '' });

  const [busy, setBusy] = useState(false);

  async function createProgram(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await api('/api/admin/programs', {
        method: 'POST',
        body: JSON.stringify({ code: progCode, name: progName, departmentId: progDeptId || null })
      });
      setProgCode(''); setProgName(''); setProgDeptId('');
      await onChanged('Program created.');
    } catch (err) { onError(err.message); }
    finally { setBusy(false); }
  }

  async function saveProgram(id) {
    setBusy(true);
    try {
      await api(`/api/admin/programs/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ code: editProg.code, name: editProg.name, departmentId: editProg.departmentId || null })
      });
      setEditProgId(null);
      await onChanged('Program updated.');
    } catch (err) { onError(err.message); }
    finally { setBusy(false); }
  }

  async function toggleProgram(row) {
    setBusy(true);
    try {
      if (row.is_active) await api(`/api/admin/programs/${row.id}/deactivate`, { method: 'POST' });
      else await api(`/api/admin/programs/${row.id}`, { method: 'PATCH', body: JSON.stringify({ isActive: true }) });
      await onChanged(`Program ${row.code} ${row.is_active ? 'deactivated' : 'reactivated'}.`);
    } catch (err) { onError(err.message); }
    finally { setBusy(false); }
  }

  async function createTerm(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await api('/api/admin/terms', {
        method: 'POST',
        body: JSON.stringify({ code: termCode, label: termLabel, academicYearId: termYearId || null })
      });
      setTermCode(''); setTermLabel(''); setTermYearId('');
      await onChanged('Term created.');
    } catch (err) { onError(err.message); }
    finally { setBusy(false); }
  }

  async function saveTerm(id) {
    setBusy(true);
    try {
      await api(`/api/admin/terms/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ code: editTerm.code, label: editTerm.label, academicYearId: editTerm.academicYearId || null })
      });
      setEditTermId(null);
      await onChanged('Term updated.');
    } catch (err) { onError(err.message); }
    finally { setBusy(false); }
  }

  async function toggleTerm(row) {
    setBusy(true);
    try {
      if (row.is_active) await api(`/api/admin/terms/${row.id}/deactivate`, { method: 'POST' });
      else await api(`/api/admin/terms/${row.id}`, { method: 'PATCH', body: JSON.stringify({ isActive: true }) });
      await onChanged(`Term ${row.code} ${row.is_active ? 'deactivated' : 'reactivated'}.`);
    } catch (err) { onError(err.message); }
    finally { setBusy(false); }
  }

  return (
    <div className="admin-stack">
      <div className="admin-grid-2">
        <SimpleCatalogCard
          title="Departments" endpoint="/api/admin/departments" itemKey="department"
          textField="name" textLabel="Department name" items={data.departments}
          onChanged={onChanged} onError={onError}
        />
        <SimpleCatalogCard
          title="Offices" endpoint="/api/admin/offices" itemKey="office"
          textField="name" textLabel="Office name" items={data.offices}
          onChanged={onChanged} onError={onError}
        />
      </div>

      <section className="admin-card">
        <div className="admin-card-head">
          <h3>Programs</h3>
          <span className="pill-count">{data.programs.length}</span>
        </div>
        <form className="inline-form" onSubmit={createProgram}>
          <input placeholder="Code (e.g. BSCS)" value={progCode} onChange={(e) => setProgCode(e.target.value)} required />
          <input placeholder="Program name" value={progName} onChange={(e) => setProgName(e.target.value)} required />
          <select value={progDeptId} onChange={(e) => setProgDeptId(e.target.value)}>
            <option value="">No department</option>
            {data.departments.map((d) => <option key={d.id} value={d.id}>{d.code} — {d.name}</option>)}
          </select>
          <button className="primary compact" disabled={busy}>Add</button>
        </form>
        <div className="table-scroll">
          <table className="admin-table">
            <thead>
              <tr><th>Code</th><th>Program name</th><th>Department</th><th>Status</th><th>Actions</th></tr>
            </thead>
            <tbody>
              {data.programs.map((row) => (
                <tr key={row.id}>
                  <td>{editProgId === row.id ? <input value={editProg.code} onChange={(e) => setEditProg({ ...editProg, code: e.target.value })} /> : <code>{row.code}</code>}</td>
                  <td>{editProgId === row.id ? <input value={editProg.name} onChange={(e) => setEditProg({ ...editProg, name: e.target.value })} /> : row.name}</td>
                  <td>
                    {editProgId === row.id ? (
                      <select value={editProg.departmentId} onChange={(e) => setEditProg({ ...editProg, departmentId: e.target.value })}>
                        <option value="">None</option>
                        {data.departments.map((d) => <option key={d.id} value={d.id}>{d.code} — {d.name}</option>)}
                      </select>
                    ) : (row.department_name ? `${row.department_code} — ${row.department_name}` : <span className="muted">Unassigned</span>)}
                  </td>
                  <td><span className={`status ${row.is_active ? 'approved' : 'inactive'}`}>{row.is_active ? 'Active' : 'Inactive'}</span></td>
                  <td className="actions-cell">
                    {editProgId === row.id ? (
                      <>
                        <button type="button" className="approve compact" disabled={busy} onClick={() => saveProgram(row.id)}>Save</button>
                        <button type="button" className="secondary compact" onClick={() => setEditProgId(null)}>Cancel</button>
                      </>
                    ) : (
                      <>
                        <button type="button" className="secondary compact" onClick={() => { setEditProgId(row.id); setEditProg({ code: row.code, name: row.name, departmentId: row.department_id ?? '' }); }}>Edit</button>
                        <button type="button" className={row.is_active ? 'danger compact' : 'approve compact'} disabled={busy} onClick={() => toggleProgram(row)}>
                          {row.is_active ? 'Deactivate' : 'Reactivate'}
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="admin-grid-2">
        <SimpleCatalogCard
          title="Academic Years" endpoint="/api/admin/academic-years" itemKey="academicYear"
          textField="label" textLabel="Academic year label" items={data.academicYears}
          onChanged={onChanged} onError={onError}
        />
        <SimpleCatalogCard
          title="Academic Periods" endpoint="/api/admin/academic-periods" itemKey="academicPeriod"
          textField="label" textLabel="Academic period label" items={data.academicPeriods}
          onChanged={onChanged} onError={onError}
        />
      </div>

      <div className="admin-grid-2">
        <section className="admin-card">
          <div className="admin-card-head">
            <h3>Terms</h3>
            <span className="pill-count">{data.terms.length}</span>
          </div>
          <form className="inline-form" onSubmit={createTerm}>
            <input placeholder="Code (e.g. 1ST)" value={termCode} onChange={(e) => setTermCode(e.target.value)} required />
            <input placeholder="Term label" value={termLabel} onChange={(e) => setTermLabel(e.target.value)} required />
            <select value={termYearId} onChange={(e) => setTermYearId(e.target.value)}>
              <option value="">No academic year</option>
              {data.academicYears.map((y) => <option key={y.id} value={y.id}>{y.code} — {y.label}</option>)}
            </select>
            <button className="primary compact" disabled={busy}>Add</button>
          </form>
          <div className="table-scroll">
            <table className="admin-table">
              <thead>
                <tr><th>Code</th><th>Label</th><th>Academic Year</th><th>Status</th><th>Actions</th></tr>
              </thead>
              <tbody>
                {data.terms.map((row) => (
                  <tr key={row.id}>
                    <td>{editTermId === row.id ? <input value={editTerm.code} onChange={(e) => setEditTerm({ ...editTerm, code: e.target.value })} /> : <code>{row.code}</code>}</td>
                    <td>{editTermId === row.id ? <input value={editTerm.label} onChange={(e) => setEditTerm({ ...editTerm, label: e.target.value })} /> : row.label}</td>
                    <td>
                      {editTermId === row.id ? (
                        <select value={editTerm.academicYearId} onChange={(e) => setEditTerm({ ...editTerm, academicYearId: e.target.value })}>
                          <option value="">None</option>
                          {data.academicYears.map((y) => <option key={y.id} value={y.id}>{y.code}</option>)}
                        </select>
                      ) : (row.academic_year_code ?? <span className="muted">—</span>)}
                    </td>
                    <td><span className={`status ${row.is_active ? 'approved' : 'inactive'}`}>{row.is_active ? 'Active' : 'Inactive'}</span></td>
                    <td className="actions-cell">
                      {editTermId === row.id ? (
                        <>
                          <button type="button" className="approve compact" disabled={busy} onClick={() => saveTerm(row.id)}>Save</button>
                          <button type="button" className="secondary compact" onClick={() => setEditTermId(null)}>Cancel</button>
                        </>
                      ) : (
                        <>
                          <button type="button" className="secondary compact" onClick={() => { setEditTermId(row.id); setEditTerm({ code: row.code, label: row.label, academicYearId: row.academic_year_id ?? '' }); }}>Edit</button>
                          <button type="button" className={row.is_active ? 'danger compact' : 'approve compact'} disabled={busy} onClick={() => toggleTerm(row)}>
                            {row.is_active ? 'Deactivate' : 'Reactivate'}
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
                {data.terms.length === 0 && <tr><td colSpan="5" className="muted">No terms yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>

        <SimpleCatalogCard
          title="Student Classifications" endpoint="/api/admin/student-classifications" itemKey="studentClassification"
          textField="label" textLabel="Classification label" items={data.studentClassifications}
          onChanged={onChanged} onError={onError}
        />
      </div>
    </div>
  );
}
