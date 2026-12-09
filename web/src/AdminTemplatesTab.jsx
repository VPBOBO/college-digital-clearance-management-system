import React, { useState } from 'react';
import { api } from './api.js';

export default function AdminTemplatesTab({ data, trFilterTemplate, onFilterTemplate, onChanged, onError }) {
  const [busy, setBusy] = useState(false);
  const [rdForm, setRdForm] = useState({ code: '', name: '', instructions: '', officeId: '' });
  const [editRdId, setEditRdId] = useState(null);
  const [editRd, setEditRd] = useState({ code: '', name: '', instructions: '', officeId: '' });
  const [ctForm, setCtForm] = useState({ code: '', name: '', academicPeriodId: '' });
  const [trForm, setTrForm] = useState({
    templateId: '', requirementDefinitionId: '', isMandatory: true,
    remarkRequiredOnReject: 'UNSPECIFIED', applicableProgramId: ''
  });

  async function run(fn, msg) {
    setBusy(true);
    try { await fn(); await onChanged(msg); }
    catch (err) { onError(err.message); }
    finally { setBusy(false); }
  }

  return (
    <div className="admin-stack">
      <section className="admin-card">
        <div className="admin-card-head">
          <h3>Requirement Definitions</h3>
          <span className="pill-count">{data.requirementDefinitions.length}</span>
        </div>
        <form className="inline-form" onSubmit={(e) => {
          e.preventDefault();
          run(async () => {
            await api('/api/admin/requirement-definitions', {
              method: 'POST',
              body: JSON.stringify({ ...rdForm, officeId: Number(rdForm.officeId) })
            });
            setRdForm({ code: '', name: '', instructions: '', officeId: '' });
          }, 'Requirement definition created.');
        }}>
          <input placeholder="Code (e.g. LIB-CLEAR)" value={rdForm.code} onChange={(e) => setRdForm({ ...rdForm, code: e.target.value })} required />
          <input placeholder="Requirement name" value={rdForm.name} onChange={(e) => setRdForm({ ...rdForm, name: e.target.value })} required />
          <select value={rdForm.officeId} onChange={(e) => setRdForm({ ...rdForm, officeId: e.target.value })} required>
            <option value="">Responsible office…</option>
            {data.offices.map((o) => <option key={o.id} value={o.id}>{o.code} — {o.name}</option>)}
          </select>
          <input placeholder="Student/reviewer instructions (optional)" value={rdForm.instructions} onChange={(e) => setRdForm({ ...rdForm, instructions: e.target.value })} />
          <button className="primary compact" disabled={busy}>Create</button>
        </form>
        <div className="table-scroll">
          <table className="admin-table">
            <thead><tr><th>Code</th><th>Name</th><th>Office</th><th>Instructions</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              {data.requirementDefinitions.map((rd) => (
                <tr key={rd.id}>
                  <td>{editRdId === rd.id ? <input value={editRd.code} onChange={(e) => setEditRd({ ...editRd, code: e.target.value })} /> : <code>{rd.code}</code>}</td>
                  <td>{editRdId === rd.id ? <input value={editRd.name} onChange={(e) => setEditRd({ ...editRd, name: e.target.value })} /> : rd.name}</td>
                  <td>
                    {editRdId === rd.id ? (
                      <select value={editRd.officeId} onChange={(e) => setEditRd({ ...editRd, officeId: e.target.value })}>
                        {data.offices.map((o) => <option key={o.id} value={o.id}>{o.code}</option>)}
                      </select>
                    ) : `${rd.office_code} — ${rd.office_name}`}
                  </td>
                  <td>{editRdId === rd.id ? <input value={editRd.instructions} onChange={(e) => setEditRd({ ...editRd, instructions: e.target.value })} /> : (rd.instructions || <span className="muted">—</span>)}</td>
                  <td><span className={`status ${rd.is_active ? 'approved' : 'inactive'}`}>{rd.is_active ? 'Active' : 'Inactive'}</span></td>
                  <td className="actions-cell">
                    {editRdId === rd.id ? (
                      <>
                        <button type="button" className="approve compact" disabled={busy} onClick={() => run(async () => {
                          await api(`/api/admin/requirement-definitions/${rd.id}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ ...editRd, officeId: Number(editRd.officeId) })
                          });
                          setEditRdId(null);
                        }, 'Requirement definition updated (existing snapshots preserved).')}>Save</button>
                        <button type="button" className="secondary compact" onClick={() => setEditRdId(null)}>Cancel</button>
                      </>
                    ) : (
                      <>
                        <button type="button" className="secondary compact" onClick={() => {
                          setEditRdId(rd.id);
                          setEditRd({ code: rd.code, name: rd.name, instructions: rd.instructions ?? '', officeId: rd.office_id });
                        }}>Edit</button>
                        <button type="button" className={rd.is_active ? 'danger compact' : 'approve compact'} disabled={busy} onClick={() => run(async () => {
                          if (rd.is_active) await api(`/api/admin/requirement-definitions/${rd.id}/deactivate`, { method: 'POST' });
                          else await api(`/api/admin/requirement-definitions/${rd.id}`, { method: 'PATCH', body: JSON.stringify({ isActive: true }) });
                        }, 'Requirement definition status updated.')}>
                          {rd.is_active ? 'Deactivate' : 'Reactivate'}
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

      <section className="admin-card">
        <div className="admin-card-head">
          <h3>Clearance Templates</h3>
          <span className="pill-count">{data.clearanceTemplates.length}</span>
        </div>
        <form className="inline-form" onSubmit={(e) => {
          e.preventDefault();
          run(async () => {
            await api('/api/admin/clearance-templates', {
              method: 'POST',
              body: JSON.stringify({ ...ctForm, academicPeriodId: Number(ctForm.academicPeriodId) })
            });
            setCtForm({ code: '', name: '', academicPeriodId: '' });
          }, 'Clearance template created.');
        }}>
          <input placeholder="Code (e.g. TPL-2026-1)" value={ctForm.code} onChange={(e) => setCtForm({ ...ctForm, code: e.target.value })} required />
          <input placeholder="Template name" value={ctForm.name} onChange={(e) => setCtForm({ ...ctForm, name: e.target.value })} required />
          <select value={ctForm.academicPeriodId} onChange={(e) => setCtForm({ ...ctForm, academicPeriodId: e.target.value })} required>
            <option value="">Academic period…</option>
            {data.academicPeriods.map((p) => <option key={p.id} value={p.id}>{p.code} — {p.label}</option>)}
          </select>
          <button className="primary compact" disabled={busy}>Create template</button>
        </form>
        <div className="table-scroll">
          <table className="admin-table">
            <thead><tr><th>Code</th><th>Name</th><th>Academic Period</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>
              {data.clearanceTemplates.map((ct) => (
                <tr key={ct.id}>
                  <td><code>{ct.code}</code></td>
                  <td>{ct.name}</td>
                  <td>{ct.academic_period_code} — {ct.academic_period_label}</td>
                  <td><span className={`status ${ct.is_active ? 'approved' : 'inactive'}`}>{ct.is_active ? 'Active' : 'Inactive'}</span></td>
                  <td>
                    <button type="button" className={ct.is_active ? 'danger compact' : 'approve compact'} disabled={busy} onClick={() => run(async () => {
                      if (ct.is_active) await api(`/api/admin/clearance-templates/${ct.id}/deactivate`, { method: 'POST' });
                      else await api(`/api/admin/clearance-templates/${ct.id}`, { method: 'PATCH', body: JSON.stringify({ isActive: true }) });
                    }, 'Clearance template status updated.')}>
                      {ct.is_active ? 'Deactivate' : 'Reactivate'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="admin-card">
        <div className="admin-card-head">
          <h3>Template Requirements</h3>
          <select value={trFilterTemplate} onChange={(e) => onFilterTemplate(e.target.value)}>
            <option value="">All templates</option>
            {data.clearanceTemplates.map((ct) => <option key={ct.id} value={ct.id}>{ct.code} — {ct.name}</option>)}
          </select>
        </div>
        <form className="inline-form" onSubmit={(e) => {
          e.preventDefault();
          run(async () => {
            await api('/api/admin/template-requirements', {
              method: 'POST',
              body: JSON.stringify({
                templateId: Number(trForm.templateId),
                requirementDefinitionId: Number(trForm.requirementDefinitionId),
                isMandatory: Boolean(trForm.isMandatory),
                remarkRequiredOnReject: trForm.remarkRequiredOnReject,
                applicableProgramId: trForm.applicableProgramId ? Number(trForm.applicableProgramId) : null
              })
            });
          }, 'Template requirement added.');
        }}>
          <select value={trForm.templateId} onChange={(e) => setTrForm({ ...trForm, templateId: e.target.value })} required>
            <option value="">Template…</option>
            {data.clearanceTemplates.map((ct) => <option key={ct.id} value={ct.id}>{ct.code}</option>)}
          </select>
          <select value={trForm.requirementDefinitionId} onChange={(e) => setTrForm({ ...trForm, requirementDefinitionId: e.target.value })} required>
            <option value="">Requirement…</option>
            {data.requirementDefinitions.map((rd) => <option key={rd.id} value={rd.id}>{rd.code} — {rd.name}</option>)}
          </select>
          <label className="check-inline">
            <input type="checkbox" checked={trForm.isMandatory} onChange={(e) => setTrForm({ ...trForm, isMandatory: e.target.checked })} />
            Mandatory
          </label>
          <select value={trForm.remarkRequiredOnReject} onChange={(e) => setTrForm({ ...trForm, remarkRequiredOnReject: e.target.value })}>
            <option value="UNSPECIFIED">Remark: UNSPECIFIED</option>
            <option value="OPTIONAL">Remark: OPTIONAL</option>
            <option value="REQUIRED">Remark: REQUIRED</option>
          </select>
          <select value={trForm.applicableProgramId} onChange={(e) => setTrForm({ ...trForm, applicableProgramId: e.target.value })}>
            <option value="">All programs</option>
            {data.programs.map((p) => <option key={p.id} value={p.id}>{p.code} only</option>)}
          </select>
          <button className="primary compact" disabled={busy}>Link requirement</button>
        </form>
        <div className="table-scroll">
          <table className="admin-table">
            <thead><tr><th>Template</th><th>Requirement</th><th>Office</th><th>Rule</th><th>Program</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>
              {data.templateRequirements.map((tr) => (
                <tr key={tr.id}>
                  <td><code>{tr.template_code}</code></td>
                  <td><code>{tr.requirement_code}</code> — {tr.requirement_name}</td>
                  <td>{tr.office_code}</td>
                  <td>{tr.is_mandatory ? 'Mandatory' : 'Optional'} · {tr.remark_required_on_reject}</td>
                  <td>{tr.applicable_program_code ? `${tr.applicable_program_code} only` : 'All programs'}</td>
                  <td><span className={`status ${tr.is_active ? 'approved' : 'inactive'}`}>{tr.is_active ? 'Active' : 'Inactive'}</span></td>
                  <td>
                    <button type="button" className={tr.is_active ? 'danger compact' : 'approve compact'} disabled={busy} onClick={() => run(async () => {
                      if (tr.is_active) await api(`/api/admin/template-requirements/${tr.id}/deactivate`, { method: 'POST' });
                      else await api(`/api/admin/template-requirements/${tr.id}`, { method: 'PATCH', body: JSON.stringify({ isActive: true }) });
                    }, 'Template requirement updated.')}>
                      {tr.is_active ? 'Deactivate' : 'Reactivate'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
