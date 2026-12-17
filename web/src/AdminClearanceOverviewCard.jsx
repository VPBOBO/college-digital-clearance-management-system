import React, { useEffect, useMemo, useState } from 'react';
import { extractVerifyCode, resolveStudentFromQr } from './qrScan.js';

export default function AdminClearanceOverviewCard({ data, scannedStudent, onClearScan, onScanResolved, onOpenVerify }) {
  const [periodFilter, setPeriodFilter] = useState('');
  const [programFilter, setProgramFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState(scannedStudent?.student?.studentNumber || '');
  const [scanError, setScanError] = useState('');

  useEffect(() => {
    if (scannedStudent?.student?.studentNumber) {
      setPeriodFilter('');
      setProgramFilter('');
      setStatusFilter('');
      setSearch(scannedStudent.student.studentNumber);
      setScanError('');
    }
  }, [scannedStudent]);

  async function handleSearchChange(val) {
    setSearch(val);
    setScanError('');
    const code = extractVerifyCode(val);
    if (!code) return;
    try {
      const resolved = await resolveStudentFromQr(code);
      if (resolved?.student?.studentNumber) {
        onScanResolved?.(resolved);
        setPeriodFilter('');
        setProgramFilter('');
        setStatusFilter('');
        setSearch(resolved.student.studentNumber);
      }
    } catch (e) {
      setScanError(e.message || 'QR code was not recognized.');
    }
  }

  const filteredRequests = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.clearanceRequests.filter((cr) => {
      if (periodFilter && String(cr.academic_period_id) !== periodFilter) return false;
      if (programFilter && cr.student_program_code_snapshot !== programFilter) return false;
      if (statusFilter) {
        const norm = (cr.clearance_status || '').toLowerCase().replace(/\s+/g, '_');
        if (norm !== statusFilter) return false;
      }
      if (!q) return true;
      return `${cr.student_number} ${cr.student_name} ${cr.student_program_code_snapshot} ${cr.template_code_snapshot}`.toLowerCase().includes(q);
    });
  }, [data.clearanceRequests, periodFilter, programFilter, statusFilter, search]);

  const exportHref = useMemo(() => {
    const qs = new URLSearchParams();
    if (periodFilter) qs.set('academicPeriodId', periodFilter);
    if (programFilter) qs.set('programCode', programFilter);
    if (statusFilter) qs.set('status', statusFilter);
    if (search.trim()) qs.set('search', search.trim());
    const q = qs.toString();
    return `/api/admin/clearance-requests/export.csv${q ? `?${q}` : ''}`;
  }, [periodFilter, programFilter, statusFilter, search]);

  const programCodes = useMemo(() => {
    const set = new Set(data.clearanceRequests.map((cr) => cr.student_program_code_snapshot).filter(Boolean));
    return [...set].sort();
  }, [data.clearanceRequests]);

  return (
    <section className="admin-card">
      <div className="admin-card-head">
        <div>
          <h3>Clearance Requests Overview</h3>
          <p className="muted small-text" style={{ margin: '4px 0 0' }}>
            Filter clearance progress across periods or programs and export a registrar CSV report.
          </p>
        </div>
        <div className="button-row">
          <span className="pill-count">{filteredRequests.length} / {data.clearanceRequests.length}</span>
          <a className="secondary compact" href={exportHref} download="cdcms-clearance-report.csv" style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}>
            Export CSV Report
          </a>
        </div>
      </div>

      {scannedStudent?.student && (
        <div className="qr-match-banner">
          <div>
            <span className="eyebrow">QR PASS MATCHED · {scannedStudent.verificationCode}</span>
            <b>{scannedStudent.student.fullName}</b>{' '}
            <span className="muted">({scannedStudent.student.studentNumber} · {[scannedStudent.student.programCode || scannedStudent.student.programName, scannedStudent.student.yearLevel].filter(Boolean).join(' · ')})</span>
          </div>
          <div className="button-row">
            {onOpenVerify && <button type="button" className="secondary compact" onClick={() => onOpenVerify(scannedStudent.verificationCode)}>View full slip</button>}
            <button type="button" className="secondary compact" onClick={() => { onClearScan?.(); setSearch(''); }}>Clear QR match</button>
          </div>
        </div>
      )}
      {scanError && <div className="notice error" style={{ marginBottom: 12 }}>{scanError}</div>}

      <div className="inline-form" style={{ marginBottom: 12 }}>
        <select value={periodFilter} onChange={(e) => setPeriodFilter(e.target.value)} aria-label="Filter by academic period">
          <option value="">All academic periods</option>
          {data.academicPeriods.map((ap) => (
            <option key={ap.id} value={ap.id}>{ap.code} — {ap.label}</option>
          ))}
        </select>
        <select value={programFilter} onChange={(e) => setProgramFilter(e.target.value)} aria-label="Filter by program">
          <option value="">All programs</option>
          {programCodes.map((code) => <option key={code} value={code}>{code}</option>)}
        </select>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Filter by clearance status">
          <option value="">All statuses</option>
          <option value="cleared">Cleared</option>
          <option value="in_progress">In Progress</option>
          <option value="action_required">Action Required</option>
        </select>
        <input
          type="search"
          placeholder="Search student, ID, or scan QR code…"
          value={search}
          onChange={(e) => handleSearchChange(e.target.value)}
        />
      </div>

      <div className="table-scroll">
        <table className="admin-table">
          <thead>
            <tr><th>Request</th><th>Student</th><th>Program (Snapshot)</th><th>Template &amp; Period (Snapshot)</th><th>Status</th><th>Progress</th></tr>
          </thead>
          <tbody>
            {filteredRequests.map((cr) => {
              const statusClass = cr.clearance_status === 'Cleared'
                ? 'approved'
                : cr.clearance_status === 'Action Required'
                  ? 'rejected'
                  : 'pending';
              return (
                <tr key={cr.id}>
                  <td><code>#{cr.id}</code></td>
                  <td>{cr.student_name} <code>({cr.student_number})</code></td>
                  <td>{cr.student_program_code_snapshot} — {cr.student_program_name_snapshot}</td>
                  <td>{cr.template_code_snapshot} · {cr.academic_period_label_snapshot}</td>
                  <td><span className={`status ${statusClass}`}>{cr.clearance_status || 'In Progress'}</span></td>
                  <td>{cr.approved_count} approved / {cr.pending_count} pending / {cr.rejected_count} action required ({cr.requirement_count} total)</td>
                </tr>
              );
            })}
            {filteredRequests.length === 0 && (
              <tr><td colSpan={6} className="muted">No clearance requests match the active filters.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
