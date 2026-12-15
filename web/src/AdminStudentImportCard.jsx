import React, { useState } from 'react';
import { api } from './api.js';

export default function AdminStudentImportCard({ data, onChanged, onError }) {
  const [csvText, setCsvText] = useState('');
  const [defaultPassword, setDefaultPassword] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);

  const activePrograms = data.programs.filter((p) => p.is_active);
  const activeTemplates = data.clearanceTemplates.filter((t) => t.is_active);

  function loadSampleCsv() {
    const p1 = activePrograms[0]?.code || 'BSIT';
    const p2 = activePrograms[1]?.code || p1;
    const c1 = data.studentClassifications.find((c) => c.is_active)?.code || '';
    const sample = [
      'username,student_number,full_name,program_code,classification_code,year_level,contact_number',
      `stu.sample1,2026-5001,"Dela Cruz, Maria",${p1},${c1},4th Year,0917-555-0101`,
      `stu.sample2,2026-5002,Juan Santos,${p2},${c1},3rd Year,0917-555-0102`
    ].join('\n');
    setCsvText(sample);
    setPreview(null);
  }

  function onFileSelected(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setCsvText(String(reader.result || ''));
      setPreview(null);
    };
    reader.readAsText(file);
  }

  async function runPreview() {
    if (!csvText.trim()) {
      onError('Paste CSV rows or select a .csv file first.');
      return;
    }
    setBusy(true);
    onError('');
    try {
      const res = await api('/api/admin/students/import-csv', {
        method: 'POST',
        body: JSON.stringify({
          csvText,
          defaultPassword,
          templateId: templateId ? Number(templateId) : null,
          dryRun: true
        })
      });
      setPreview(res);
    } catch (err) {
      setPreview(null);
      onError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function commitImport() {
    setBusy(true);
    onError('');
    try {
      const res = await api('/api/admin/students/import-csv', {
        method: 'POST',
        body: JSON.stringify({
          csvText,
          defaultPassword,
          templateId: templateId ? Number(templateId) : null,
          dryRun: false
        })
      });
      setCsvText('');
      setDefaultPassword('');
      setPreview(null);
      const assignedNote = res.assignedClearancesCount > 0
        ? ` and assigned ${res.assignedClearancesCount} clearance request(s)`
        : '';
      await onChanged(`Imported ${res.createdProfilesCount} student account(s)${assignedNote}.`);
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
          <h3>Batch CSV Student Roster Import</h3>
          <p className="muted small-text" style={{ margin: '4px 0 0' }}>
            Columns: <code>username, student_number, full_name, program_code</code> (optional: <code>password, classification_code, year_level, contact_number</code>).
          </p>
        </div>
        <button type="button" className="secondary compact" onClick={loadSampleCsv} disabled={busy}>
          Load sample CSV
        </button>
      </div>

      <div className="inline-form" style={{ marginBottom: 10 }}>
        <input type="file" accept=".csv,text/csv" onChange={onFileSelected} disabled={busy} aria-label="Upload student CSV file" />
        <input
          type="password"
          placeholder="Default password (min 8 chars, for rows without password)"
          value={defaultPassword}
          onChange={(e) => { setDefaultPassword(e.target.value); setPreview(null); }}
          disabled={busy}
        />
        <select value={templateId} onChange={(e) => { setTemplateId(e.target.value); setPreview(null); }} disabled={busy}>
          <option value="">Optional: auto-assign clearance template…</option>
          {activeTemplates.map((ct) => (
            <option key={ct.id} value={ct.id}>{ct.code} — {ct.name} ({ct.academic_period_code})</option>
          ))}
        </select>
      </div>

      <textarea
        className="csv-textarea"
        rows={5}
        placeholder="username,student_number,full_name,program_code,classification_code,year_level,contact_number"
        value={csvText}
        onChange={(e) => { setCsvText(e.target.value); setPreview(null); }}
        disabled={busy}
      />

      <div className="button-row" style={{ marginTop: 10 }}>
        <button type="button" className="secondary compact" onClick={runPreview} disabled={busy || !csvText.trim()}>
          Validate &amp; Preview CSV
        </button>
        <button
          type="button"
          className="approve compact"
          onClick={commitImport}
          disabled={busy || !preview || preview.errorCount > 0 || preview.validCount === 0}
        >
          {preview && preview.errorCount === 0
            ? `Import ${preview.validCount} Student${preview.validCount === 1 ? '' : 's'}${preview.willAssignTemplate ? ' & Assign Template' : ''}`
            : 'Import Students'}
        </button>
      </div>

      {preview && (
        <div className="csv-preview">
          <p className="small-text" style={{ margin: '12px 0 8px' }}>
            <strong>Preview:</strong> {preview.validCount} valid, {preview.errorCount} with error(s) out of {preview.totalRows} row(s).
            {preview.willAssignTemplate && <> Auto-assign template: <code>{preview.willAssignTemplate.code}</code>.</>}
          </p>
          <div className="table-scroll">
            <table className="admin-table">
              <thead>
                <tr><th>Row</th><th>Username</th><th>Student #</th><th>Full Name</th><th>Program</th><th>Status / Errors</th></tr>
              </thead>
              <tbody>
                {preview.rows.map((r) => (
                  <tr key={r.rowNumber}>
                    <td>{r.rowNumber}</td>
                    <td><code>{r.username || '—'}</code></td>
                    <td><code>{r.studentNumber || '—'}</code></td>
                    <td>{r.fullName || '—'}</td>
                    <td>{r.programCode || '—'}</td>
                    <td>
                      {r.status === 'valid'
                        ? <span className="status approved">Valid</span>
                        : <span className="status rejected">{r.errors.join(' ')}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
