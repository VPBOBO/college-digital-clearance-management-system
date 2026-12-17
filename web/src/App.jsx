import { extractVerifyCode, resolveStudentFromQr } from './qrScan.js';
import React, { useEffect, useMemo, useState } from 'react';
import QuickRemarkChips from './QuickRemarkChips.jsx';
import ReviewQueueToolbar, { filterReviewItems } from './ReviewQueueToolbar.jsx';
import { api } from './api.js';
import AdminDashboard from './AdminDashboard.jsx';
import InstructorDashboard from './InstructorDashboard.jsx';

function svgToDataUri(svg) {
  if (typeof svg !== 'string' || !svg.trim().startsWith('<svg')) return '';
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function Login({ onLogin, onOpenVerify }) {
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true); setError('');
    try {
      await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username, password }) });
      await onLogin();
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }

  return <main className="login-shell">
    <section className="login-card">
      <div className="brand-mark">C</div>
      <p className="eyebrow">SAMPLE COLLEGE · DEMONSTRATION</p>
      <h1>CDCMS Clearance Portal</h1>
      <p className="muted">Sign in as a system administrator, office reviewer, instructor, or student.</p>
      <form onSubmit={submit} className="form-stack">
        <label>Username<input autoComplete="username" value={username} onChange={e=>setUsername(e.target.value)} required /></label>
        <label>Password<input type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} required /></label>
        {error && <div className="notice error">{error}</div>}
        <button className="primary" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
      </form>
      <div className="verify-entry">
        <button type="button" className="secondary" style={{width:'100%'}} onClick={onOpenVerify}>Verify a Clearance Slip</button>
      </div>
      <p className="tiny">Demo accounts are created by the local seed command using <code>SEED_PASSWORD</code> (defaults to <code>test123</code> in <code>backend/.env.example</code>).</p>
    </section>
  </main>;
}

function VerificationPage({ initialCode, onBack, onSignInToReview, isAuthenticated }) {
  const [codeInput, setCodeInput] = useState(initialCode || '');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function lookup(code) {
    const cleaned = extractVerifyCode(code) || (code || '').trim().toUpperCase();
    if (!cleaned) return;
    setBusy(true); setError(''); setResult(null);
    try {
      const data = await api(`/api/verify/${encodeURIComponent(cleaned)}`);
      setResult(data);
    } catch (e) {
      setError(e.message || 'Verification code could not be confirmed.');
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (initialCode) lookup(initialCode);
  }, [initialCode]);

  function onSubmit(event) {
    event.preventDefault();
    lookup(codeInput);
  }

  return <>
    <header className="topbar">
      <div className="brand"><span className="brand-mark small">C</span><div><b>CDCMS</b><small>Clearance Verification</small></div></div>
      <div className="user-area">
        {!isAuthenticated && onSignInToReview && (
          <button className="secondary compact" onClick={() => onSignInToReview(codeInput || initialCode || '')}>
            Reviewer Sign In
          </button>
        )}
        <button className="quiet" onClick={onBack}>{isAuthenticated ? 'Back to Portal' : 'Sign In'}</button>
      </div>
    </header>
    <main className="page-wrap">
      <div className="page-heading">
        <div>
          <p className="eyebrow">REGISTRAR &amp; PUBLIC VERIFICATION</p>
          <h1>Verify Clearance Slip</h1>
          <p className="muted">Scan a slip QR code or enter its verification ID to confirm live clearance authenticity.</p>
        </div>
      </div>

      <form onSubmit={onSubmit} className="verify-search-bar">
        <input
          value={codeInput}
          onChange={e => setCodeInput(e.target.value)}
          placeholder="e.g. CDCMS-1-A1B2C3D4E5 or scanned QR link"
          aria-label="Verification code"
          required
        />
        <button className="primary" disabled={busy}>{busy ? 'Checking…' : 'Verify'}</button>
      </form>

      {error && <div className="notice error"><b>Not Verified:</b> {error}</div>}

      {result && <article className="request-card verify-result-card">
        <div className="request-heading">
          <div>
            <span className="eyebrow">AUTHENTIC RECORD · {result.verificationCode}</span>
            <h2>Clearance #{result.requestId}</h2>
            <p className="muted small-text">Checked live on {new Date(result.verifiedAt).toLocaleString()}</p>
          </div>
          <span className={`status ${result.completion.isComplete ? 'approved' : (result.completion.mandatoryRejected > 0 ? 'rejected' : 'pending')}`}>
            {result.completion.displayLabel}
          </span>
        </div>
        {!isAuthenticated && onSignInToReview && (
          <div className="qr-callout no-print">
            <span>Are you a Librarian, Instructor, Adviser, Office Staff, or Admin?</span>
            <button type="button" className="primary compact" onClick={() => onSignInToReview(result.verificationCode)}>
              Sign in to review this student
            </button>
          </div>
        )}

        <dl className="student-form-meta">
          <div><dt>Student Name</dt><dd>{result.student?.fullName || '—'}</dd></div>
          <div><dt>ID Number</dt><dd>{result.student?.studentNumber || '—'}</dd></div>
          <div><dt>Course / Year Level</dt><dd>{[result.student?.programCode || result.student?.programName, result.student?.yearLevel].filter(Boolean).join(' · ') || '—'}</dd></div>
          <div><dt>Academic Period</dt><dd>{result.academicPeriod || '—'}</dd></div>
          <div><dt>Mandatory Progress</dt><dd>{result.completion.mandatoryApproved} / {result.completion.mandatoryTotal} cleared</dd></div>
        </dl>

        <div className="table-scroll">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Code</th>
                <th>Requirement</th>
                <th>Signatory</th>
                <th>Status</th>
                <th>Date</th>
              </tr>
            </thead>
            <tbody>
              {(result.requirements || []).map(item => (
                <tr key={`${item.responsibilityType}-${item.recordId}`}>
                  <td><code>{item.requirementCode}</code></td>
                  <td>{item.requirementName}</td>
                  <td>{item.responsibleParty || '—'}</td>
                  <td><span className={`status ${item.status.toLowerCase()}`}>{item.status === 'Rejected' ? 'Action Required' : item.status}</span></td>
                  <td>{item.decidedAt ? String(item.decidedAt).slice(0, 10) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </article>}
    </main>
  </>;
}

function Header({ user, onLogout, roleBadge = 'Portal' }) {
  return <header className="topbar">
    <div className="brand"><span className="brand-mark small">C</span><div><b>CDCMS</b><small>{roleBadge}</small></div></div>
    <div className="user-area"><span>{user.displayName}</span><button className="quiet" onClick={onLogout}>Sign out</button></div>
  </header>;
}

function ReviewItem({ item, onDecision, busy, selectable, selected, onToggleSelect }) {
  const [remark, setRemark] = useState('');
  const [showReject, setShowReject] = useState(false);
  const needsStamp = (item.requirement_instructions || '').toLowerCase().includes('stamp');
  const isApproved = item.status === 'Approved';
  const isActionRequired = item.status === 'Rejected';
  const signMode = needsStamp ? 'Signature & Stamp' : 'Signature';
  const badgeLabel = isApproved && needsStamp ? 'Cleared & Stamped' : isActionRequired ? 'Action Required' : item.status;
  const decidedDate = item.decided_at ? String(item.decided_at).slice(0, 10) : '';
  return <article className={`item-card${selected ? ' selected' : ''}`}>
    <div className="item-top">
      <div className="item-head-left">
        {selectable && <input
          type="checkbox"
          className="bulk-check"
          checked={selected}
          disabled={busy}
          onChange={() => onToggleSelect(item.record_id)}
          aria-label={`Select ${item.student_name} - ${item.requirement_name}`}
        />}
        <div><span className="code">{item.requirement_code}</span><h3>{item.requirement_name}</h3></div>
      </div>
      <span className={`status ${item.status.toLowerCase()}`}>{badgeLabel}</span>
    </div>
    {item.requirement_instructions && <p className="instructions-note"><b>Instructions:</b> {item.requirement_instructions}</p>}
    <div className="item-meta">
      <span>
        <small>Student</small>
        <b>{item.student_name}</b>
        <small>{[item.student_number, item.program_name, item.year_level].filter(Boolean).join(' · ')}</small>
        {item.contact_number && <small>Contact: {item.contact_number}</small>}
      </span>
      <span>
        <small>Responsible office</small>
        <b>{item.office_name}</b>
        {item.academic_period && <small>{item.academic_period}</small>}
      </span>
      <span>
        <small>Sign-off ({item.is_mandatory ? 'Mandatory' : 'Optional'})</small>
        <b>{isApproved ? `Signed (${signMode})` : signMode}</b>
        {decidedDate && <small>Updated: {decidedDate}</small>}
      </span>
    </div>
    {item.latest_remark && <p className={`instructions-note${isActionRequired ? ' deficiency-callout' : ''}`}><b>{isActionRequired ? 'Deficiency note:' : 'Recorded note:'}</b> {item.latest_remark}</p>}
    {item.status === 'Pending' && <div className="decision-area">
      {showReject ? <div className="reject-box">
        <label>What does the student need to settle? (optional)
          <small className="muted" style={{display:'block',marginTop:'2px',marginBottom:'6px'}}>The student will see this note and you can approve the item once it is resolved.</small>
          <QuickRemarkChips value={remark} onChange={setRemark} disabled={busy} />
          <textarea rows="2" value={remark} onChange={e=>setRemark(e.target.value)} placeholder="e.g., Return borrowed book, settle balance, or submit missing form…" />
        </label>
        <div className="button-row"><button className="danger" disabled={busy} onClick={()=>onDecision(item.record_id,'Rejected',remark,'Pending')}>Mark Action Required</button><button className="secondary" onClick={()=>setShowReject(false)}>Cancel</button></div>
      </div> : <div className="button-row"><button className="approve" disabled={busy} onClick={()=>onDecision(item.record_id,'Approved',undefined,'Pending')}>{needsStamp ? 'Approve & Stamp' : 'Approve'}</button><button className="secondary" disabled={busy} onClick={()=>setShowReject(true)}>Flag Deficiency</button></div>}
    </div>}
    {isActionRequired && <div className="decision-area">
      <div className="resolve-box">
        <p className="muted small-text" style={{margin:'0 0 8px 0'}}>On hold for student action. Once the student settles this deficiency, approve it below to clear them.</p>
        <div className="button-row">
          <button className="approve" disabled={busy} onClick={()=>onDecision(item.record_id,'Approved',null,'Rejected')}>{needsStamp ? 'Resolve & Stamp' : 'Resolve & Approve'}</button>
        </div>
      </div>
    </div>}
  </article>;
}

function StaffDashboard({ user, scannedStudent, onClearScan, onScanResolved, onOpenVerify }) {
  const [filter, setFilter] = useState(scannedStudent ? 'All' : 'Pending');
  const [search, setSearch] = useState(scannedStudent?.student?.studentNumber || '');
  const [scanError, setScanError] = useState('');

  useEffect(() => {
    if (scannedStudent?.student?.studentNumber) {
      setFilter('All');
      setRequirementCode('');
      setProgramName('');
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
        setFilter('All');
        setRequirementCode('');
        setProgramName('');
        setSearch(resolved.student.studentNumber);
        setMessage(`Matched student from QR: ${resolved.student.fullName} (${resolved.student.studentNumber}).`);
      }
    } catch (e) {
      setScanError(e.message || 'QR code was not recognized.');
    }
  }
  const [requirementCode, setRequirementCode] = useState('');
  const [programName, setProgramName] = useState('');
  const [items, setItems] = useState([]);
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function load() {
    setBusy(true); setError('');
    try {
      const result = await api(`/api/staff/review-items?status=${filter}`);
      setItems(result.items);
      setSelectedIds(new Set());
    }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  useEffect(()=>{ setRequirementCode(''); setProgramName(''); load(); },[filter]);

  const filteredItems = useMemo(
    () => filterReviewItems(items, { search, requirementCode, programName }),
    [items, search, requirementCode, programName]
  );
  const selectableItems = useMemo(
    () => filteredItems.filter(x => x.status === 'Pending' || x.status === 'Rejected'),
    [filteredItems]
  );
  const visibleSelectedIds = useMemo(
    () => selectableItems.filter(x => selectedIds.has(x.record_id)).map(x => x.record_id),
    [selectableItems, selectedIds]
  );
  const allSelected = selectableItems.length > 0 && visibleSelectedIds.length === selectableItems.length;
  const hasNarrowFilter = Boolean(search.trim() || requirementCode || programName);

  function toggleSelect(recordId) {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(recordId)) next.delete(recordId);
      else next.add(recordId);
      return next;
    });
  }

  function toggleSelectAll() {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (allSelected) {
        for (const it of selectableItems) next.delete(it.record_id);
      } else {
        for (const it of selectableItems) next.add(it.record_id);
      }
      return next;
    });
  }

  async function bulkApprove() {
    if (visibleSelectedIds.length === 0) return;
    setBusy(true); setMessage(''); setError('');
    try {
      const res = await api('/api/staff/review-items/bulk-approve', {
        method: 'POST',
        body: JSON.stringify({ recordIds: visibleSelectedIds })
      });
      const skippedNote = res.skippedCount > 0 ? ` (${res.skippedCount} already approved)` : '';
      setMessage(`Bulk approved ${res.approvedCount} ${res.approvedCount === 1 ? 'requirement' : 'requirements'}${skippedNote}.`);
      await load();
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }

  async function decide(recordId, decision, remark, fromStatus) {
    setBusy(true); setMessage(''); setError('');
    try {
      await api(`/api/staff/review-items/${recordId}/decision`, {method:'POST',body:JSON.stringify({decision,remark})});
      if (decision === 'Rejected') {
        setMessage('Marked as Action Required. The student will see your note, and you can approve it under the Action Required filter once resolved.');
      } else if (fromStatus === 'Rejected') {
        setMessage('Deficiency resolved and requirement approved.');
      } else {
        setMessage('Requirement approved successfully.');
      }
      await load();
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }

  const filterLabel = filter === 'Rejected' ? 'action required' : filter === 'All' ? 'review' : filter.toLowerCase();
  const pendingCount = useMemo(()=>items.filter(x=>x.status==='Pending').length,[items]);
  return <>
    <Header user={user} roleBadge="Staff Portal" onLogout={async()=>{await api('/api/auth/logout',{method:'POST'});window.location.reload();}} />
    <main className="page-wrap">
      <div className="page-heading"><div><p className="eyebrow">OFFICE REVIEW WORKSPACE</p><h1>Review requirements</h1><p className="muted">Filter by student, program, or requirement to approve individually or in bulk, or flag a deficiency.</p></div><div className="counter"><strong>{pendingCount}</strong><span>{filter==='Pending'?'Pending in this view':'Pending shown'}</span></div></div>
      <ReviewQueueToolbar
        items={items}
        statusFilter={filter}
        onStatusChange={setFilter}
        statusAllLabel="All Requirements"
        search={search}
        onSearchChange={handleSearchChange}
        requirementCode={requirementCode}
        onRequirementChange={setRequirementCode}
        programName={programName}
        onProgramChange={setProgramName}
        onRefresh={load}
        busy={busy}
      />
      {scannedStudent?.student && (
        <div className="qr-match-banner">
          <div>
            <span className="eyebrow">QR PASS MATCHED · {scannedStudent.verificationCode}</span>
            <b>{scannedStudent.student.fullName}</b>{' '}
            <span className="muted">({scannedStudent.student.studentNumber} · {[scannedStudent.student.programCode || scannedStudent.student.programName, scannedStudent.student.yearLevel].filter(Boolean).join(' · ')})</span>
          </div>
          <div className="button-row">
            {onOpenVerify && <button type="button" className="secondary compact" onClick={() => onOpenVerify(scannedStudent.verificationCode)}>View full slip</button>}
            <button type="button" className="secondary compact" onClick={() => { onClearScan?.(); setSearch(''); setFilter('Pending'); setMessage(''); }}>Clear QR match</button>
          </div>
        </div>
      )}
      {scanError && <div className="notice error">{scanError}</div>}
      {hasNarrowFilter && <p className="queue-match-note">Showing {filteredItems.length} of {items.length} {filterLabel} items.</p>}
      {selectableItems.length > 0 && <div className="bulk-bar">
        <label className="check-inline">
          <input type="checkbox" checked={allSelected} disabled={busy} onChange={toggleSelectAll} />
          Select all visible ({selectableItems.length})
        </label>
        <div className="bulk-bar-actions">
          {visibleSelectedIds.length > 0 && <button type="button" className="secondary compact" disabled={busy} onClick={() => setSelectedIds(new Set())}>Clear</button>}
          <button type="button" className="approve compact" disabled={busy || visibleSelectedIds.length === 0} onClick={bulkApprove}>
            Approve Selected ({visibleSelectedIds.length})
          </button>
        </div>
      </div>}
      {message && <div className="notice success">{message}</div>}
      {error && <div className="notice error">{error}</div>}
      {busy && <p className="muted">Loading…</p>}
      {!busy && filteredItems.length===0 && <div className="empty"><div className="empty-icon">✓</div><h2>{hasNarrowFilter ? 'No matching items' : `No ${filterLabel} items`}</h2><p className="muted">{hasNarrowFilter ? 'Try clearing the search box or filter dropdowns.' : 'There are no items matching this filter for your office assignment.'}</p></div>}
      <section className="item-list">{filteredItems.map(item=><ReviewItem key={item.record_id} item={item} onDecision={decide} busy={busy} selectable={item.status==='Pending'||item.status==='Rejected'} selected={selectedIds.has(item.record_id)} onToggleSelect={toggleSelect} />)}</section>
    </main>
  </>;
}

function statusRank(status) {
  if (status === 'Rejected') return 0;
  if (status === 'Approved') return 2;
  return 1;
}

function matchesStudentFilter(status, filter) {
  if (filter === 'All') return true;
  if (filter === 'Approved') return status === 'Approved';
  if (filter === 'Rejected') return status === 'Rejected';
  return status !== 'Approved' && status !== 'Rejected';
}

function StudentRequirementRow({ item }) {
  const needsStamp = /stamp/i.test(item.instructions || '');
  const signMode = needsStamp ? 'Signature & Stamp' : 'Signature';
  const isApproved = item.status === 'Approved';
  const isActionRequired = item.status === 'Rejected';
  const statusKey = item.status.toLowerCase();
  const badgeText = isApproved && needsStamp ? 'Cleared & Stamped' : isActionRequired ? 'Action Required' : item.status;

  return <div className={`student-item${isActionRequired ? ' student-item-action' : ''}`}>
    <div>
      <b>{item.requirementName}</b>
      <small>{item.requirementCode}{item.isMandatory?' · Mandatory':' · Optional'}{item.responsibleParty?` · ${item.responsibilityType==='INSTRUCTOR'?'Instructor':'Office'}: ${item.responsibleParty}`:''}{item.decidedAt?` · ${new Date(item.decidedAt).toLocaleDateString()}`:''}</small>
      {!isApproved && item.instructions && <small className="instructions-note">{item.instructions}</small>}
      {isActionRequired ? (
        <small className="remark">
          <b>What to settle:</b> {item.remark || `Coordinate with ${item.responsibleParty || 'this office/instructor'} to clear this requirement.`} — Once settled, they will mark this item Approved here.
        </small>
      ) : (
        item.remark && <small className="remark">Reviewer note: {item.remark}</small>
      )}
    </div>
    <div className="item-signoff">
      <span className="print-sign-line">{isApproved?`${badgeText} · ${signMode}`:signMode}</span>
      <span className={`status ${statusKey}`}>{badgeText}</span>
    </div>
  </div>;
}

function StudentRequestCard({ request }) {
  const [filter, setFilter] = useState('All');
  const [pendingPrint, setPendingPrint] = useState(false);
  const [showQrModal, setShowQrModal] = useState(false);

  useEffect(() => {
    if (!showQrModal) return;
    function onKeyDown(e) { if (e.key === 'Escape') setShowQrModal(false); }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showQrModal]);

  useEffect(() => {
    if (pendingPrint && filter === 'All') {
      setPendingPrint(false);
      window.print();
    }
  }, [pendingPrint, filter]);

  function handlePrint() {
    if (filter !== 'All') {
      setFilter('All');
      setPendingPrint(true);
    } else {
      window.print();
    }
  }

  const allItems = request.requirements || [];
  const counts = useMemo(() => {
    let pending = 0;
    let rejected = 0;
    let approved = 0;
    for (const item of allItems) {
      if (item.status === 'Approved') approved++;
      else if (item.status === 'Rejected') rejected++;
      else pending++;
    }
    return { all: allItems.length, pending, rejected, approved };
  }, [allItems]);

  const grouped = useMemo(() => {
    const facultyAll = [];
    const officeAll = [];
    for (const item of allItems) {
      if (String(item.responsibilityType || '').toUpperCase() === 'INSTRUCTOR') facultyAll.push(item);
      else officeAll.push(item);
    }
    const facultyApproved = facultyAll.filter(i => i.status === 'Approved').length;
    const officeApproved = officeAll.filter(i => i.status === 'Approved').length;
    const facultyShown = facultyAll
      .filter(i => matchesStudentFilter(i.status, filter))
      .sort((a, b) => statusRank(a.status) - statusRank(b.status));
    const officeShown = officeAll
      .filter(i => matchesStudentFilter(i.status, filter))
      .sort((a, b) => statusRank(a.status) - statusRank(b.status));
    return {
      facultyTotal: facultyAll.length,
      facultyApproved,
      facultyShown,
      officeTotal: officeAll.length,
      officeApproved,
      officeShown
    };
  }, [allItems, filter]);

  const pct = request.completion.mandatoryTotal
    ? (request.completion.mandatoryApproved / request.completion.mandatoryTotal) * 100
    : 0;
  const qrSrc = svgToDataUri(request.verification?.qrSvg);

  const filterChips = [
    { key: 'All', label: `All (${counts.all})` },
    { key: 'Pending', label: `Pending (${counts.pending})` },
    { key: 'Rejected', label: `Action Required (${counts.rejected})` },
    { key: 'Approved', label: `Cleared (${counts.approved})` }
  ];

  return <article className="request-card">
    <div className="request-heading">
      <div><span className="eyebrow">{request.academicPeriod}</span><h2>Clearance #{request.requestId}</h2></div>
      <div className="request-actions">
        {qrSrc && <button type="button" className="primary no-print" onClick={() => setShowQrModal(true)}>Show QR Pass</button>}
        <button type="button" className="secondary no-print" onClick={handlePrint}>Print form</button>
        <span className={`status ${request.completion.isComplete?'approved':(request.completion.mandatoryRejected>0?'rejected':'pending')}`}>{request.completion.displayLabel}</span>
      </div>
    </div>

    {request.student && <dl className="student-form-meta">
      <div><dt>Name</dt><dd>{request.student.fullName || '—'}</dd></div>
      <div><dt>ID Number</dt><dd>{request.student.studentNumber || '—'}</dd></div>
      <div><dt>Course / Year Level</dt><dd>{[request.student.programCode || request.student.programName, request.student.yearLevel].filter(Boolean).join(' · ') || '—'}</dd></div>
      <div><dt>Contact No.</dt><dd>{request.student.contactNumber || '—'}</dd></div>
      <div><dt>Semester / School Year</dt><dd>{request.academicPeriod || '—'}</dd></div>
    </dl>}

    <div className="progress-line">
      <span className={request.completion.isComplete ? 'complete' : ''} style={{width:`${pct}%`}} />
    </div>
    <p className="muted small-text">{request.completion.mandatoryApproved} of {request.completion.mandatoryTotal} mandatory requirements approved</p>

    {request.completion.mandatoryRejected > 0 && <button
      type="button"
      className="notice error action-banner-btn no-print"
      onClick={() => setFilter(filter === 'Rejected' ? 'All' : 'Rejected')}
    >
      <b>Action Required ({request.completion.mandatoryRejected} {request.completion.mandatoryRejected === 1 ? 'item' : 'items'}):</b>{' '}
      {filter === 'Rejected'
        ? 'Showing Action Required items below. Click to show all requirements.'
        : 'Click here to filter Action Required items and see what to settle.'}
    </button>}

    <div className="student-filter-bar no-print" role="tablist" aria-label="Filter clearance requirements">
      {filterChips.map(chip => (
        <button
          key={chip.key}
          type="button"
          className={`chip-btn${filter === chip.key ? ' active' : ''}`}
          onClick={() => setFilter(chip.key)}
        >
          {chip.label}
        </button>
      ))}
    </div>

    {grouped.facultyShown.length === 0 && grouped.officeShown.length === 0 && (
      <p className="muted small-text" style={{marginTop:'14px'}}>No requirements match this filter.</p>
    )}

    {grouped.facultyShown.length > 0 && <section className="student-section">
      <div className="section-group-head">
        <h3>Subjects &amp; Adviser</h3>
        <span className={`pill-count${filter === 'All' && grouped.facultyApproved === grouped.facultyTotal && grouped.facultyTotal > 0 ? ' cleared' : ''}`}>
          {filter === 'All' ? `${grouped.facultyApproved}/${grouped.facultyTotal} cleared` : `${grouped.facultyShown.length} shown`}
        </span>
      </div>
      {grouped.facultyShown.map(item => (
        <StudentRequirementRow key={`${item.responsibilityType??'INSTRUCTOR'}-${item.recordId}`} item={item} />
      ))}
    </section>}

    {grouped.officeShown.length > 0 && <section className="student-section">
      <div className="section-group-head">
        <h3>Offices &amp; Organizations</h3>
        <span className={`pill-count${filter === 'All' && grouped.officeApproved === grouped.officeTotal && grouped.officeTotal > 0 ? ' cleared' : ''}`}>
          {filter === 'All' ? `${grouped.officeApproved}/${grouped.officeTotal} cleared` : `${grouped.officeShown.length} shown`}
        </span>
      </div>
      {grouped.officeShown.map(item => (
        <StudentRequirementRow key={`${item.responsibilityType??'OFFICE'}-${item.recordId}`} item={item} />
      ))}
    </section>}

    {request.verification && <footer className="verification-box">
      {qrSrc && <img src={qrSrc} alt={`Verification QR for ${request.verification.code}`} className="qr-img" />}
      <div className="verification-details">
        <span className="eyebrow">DIGITAL VERIFICATION</span>
        <b>{request.verification.code}</b>
        <p className="muted small-text">Scan QR or visit the verification link to confirm this clearance slip against live campus records.</p>
        <a className="verify-link no-print" href={`/?verify=${encodeURIComponent(request.verification.code)}`} target="_blank" rel="noreferrer">
          Open verification page
        </a>
      </div>
    </footer>}
    {showQrModal && request.verification && (
      <div className="qr-modal-backdrop no-print" role="dialog" aria-modal="true" aria-label="Student Clearance QR Pass" onClick={() => setShowQrModal(false)}>
        <div className="qr-modal-card" onClick={e => e.stopPropagation()}>
          <span className="eyebrow">STUDENT CLEARANCE QR PASS</span>
          <h2>{request.student?.fullName || `Clearance #${request.requestId}`}</h2>
          <p className="muted small-text" style={{ margin: '2px 0 12px' }}>
            {[request.student?.studentNumber, request.student?.programCode || request.student?.programName, request.student?.yearLevel].filter(Boolean).join(' · ')}
          </p>
          {qrSrc && (
            <div className="qr-modal-frame">
              <img src={qrSrc} alt={`QR Pass for ${request.verification.code}`} />
            </div>
          )}
          <code className="qr-modal-code">{request.verification.code}</code>
          <p className="muted small-text" style={{ margin: '10px 0 16px' }}>
            Show this QR pass to your Librarian, Instructor, Adviser, Office Staff, or Admin to pull up your clearance instantly.
          </p>
          <button type="button" className="primary" style={{ width: '100%' }} onClick={() => setShowQrModal(false)}>Done</button>
        </div>
      </div>
    )}
  </article>;
}

function StudentDashboard({ user }) {
  const [requests,setRequests] = useState([]);
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(true);
  async function load() {
    setBusy(true);setError('');
    try { const result=await api('/api/student/clearance-requests');setRequests(result.requests); }
    catch(e){setError(e.message);} finally{setBusy(false);}
  }
  useEffect(()=>{load();},[]);
  return <>
    <Header user={user} roleBadge="Student Portal" onLogout={async()=>{await api('/api/auth/logout',{method:'POST'});window.location.reload();}} />
    <main className="page-wrap">
      <div className="page-heading"><div><p className="eyebrow">STUDENT WORKSPACE</p><h1>My clearance</h1><p className="muted">Your assigned requirements and current progress.</p></div><button className="secondary" onClick={load}>Refresh</button></div>
      {error && <div className="notice error">{error}</div>}
      {busy && <p className="muted">Loading your clearance…</p>}
      {!busy && requests.length===0 && <div className="empty"><h2>No clearance request found</h2><p className="muted">Ask your administrator to assign a clearance template.</p></div>}
      <section className="student-requests">{requests.map(request=><StudentRequestCard key={request.requestId} request={request} />)}</section>
    </main>
  </>;
}

function isReviewerUser(u) {
  if (!u || !Array.isArray(u.roles)) return false;
  return u.roles.includes('System Administrator')
    || u.roles.includes('Administrative Office Personnel')
    || u.roles.includes('Instructor / Faculty Member');
}

export default function App() {
  const initialVerifyParam = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('verify');
  }, []);
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [manualVerifyCode, setManualVerifyCode] = useState(null);
  const [pendingReviewerCode, setPendingReviewerCode] = useState(() => extractVerifyCode(initialVerifyParam || '') || '');
  const [scannedStudent, setScannedStudent] = useState(null);
  const [scanError, setScanError] = useState('');

  async function resolveForReviewer(code) {
    const cleaned = extractVerifyCode(code);
    if (!cleaned) return null;
    try {
      const resolved = await resolveStudentFromQr(cleaned);
      setScannedStudent(resolved);
      setScanError('');
      window.history.replaceState({}, '', window.location.pathname);
      return resolved;
    } catch (e) {
      setScanError(e.message || 'QR verification code was not recognized.');
      return null;
    }
  }

  async function loadUser(pendingCodeOverride) {
    setChecking(true);
    try {
      const result = await api('/api/me');
      const signedInUser = result.user;
      setUser(signedInUser);
      setLoadError('');
      const codeToResolve = pendingCodeOverride ?? pendingReviewerCode;
      if (codeToResolve && isReviewerUser(signedInUser)) {
        setManualVerifyCode(null);
        setPendingReviewerCode('');
        await resolveForReviewer(codeToResolve);
      } else if (initialVerifyParam !== null && !isReviewerUser(signedInUser) && manualVerifyCode === null) {
        setManualVerifyCode(initialVerifyParam);
      }
    } catch (e) {
      if (e.status !== 401) setLoadError(e.message);
      setUser(null);
      if (initialVerifyParam !== null && manualVerifyCode === null && pendingCodeOverride === undefined) {
        setManualVerifyCode(initialVerifyParam);
      }
    } finally {
      setChecking(false);
    }
  }

  useEffect(() => {
    loadUser();
  }, []);

  function exitVerifyMode() {
    window.history.replaceState({}, '', window.location.pathname);
    setManualVerifyCode(null);
  }

  function openVerify(code = '') {
    setManualVerifyCode(code || '');
  }

  function clearScan() {
    setScannedStudent(null);
    setScanError('');
    setPendingReviewerCode('');
  }

  function startReviewerSignIn(code) {
    const cleaned = extractVerifyCode(code) || '';
    if (cleaned) setPendingReviewerCode(cleaned);
    setManualVerifyCode(null);
  }

  if (checking) return <main className="loading">Connecting to CDCMS…</main>;

  if (manualVerifyCode !== null) {
    return (
      <VerificationPage
        initialCode={manualVerifyCode}
        isAuthenticated={Boolean(user)}
        onBack={exitVerifyMode}
        onSignInToReview={!user ? startReviewerSignIn : undefined}
      />
    );
  }

  if (!user) {
    return (
      <>
        <Login onLogin={() => loadUser(pendingReviewerCode)} onOpenVerify={() => openVerify('')} />
        {pendingReviewerCode && (
          <div className="floating-info">Sign in as Staff, Instructor, Adviser, or Admin to open scanned student ({pendingReviewerCode}).</div>
        )}
        {loadError && <div className="floating-error">{loadError}</div>}
      </>
    );
  }

  const scanBannerError = scanError ? <div className="floating-error">{scanError}</div> : null;

  if (user.roles.includes('System Administrator')) {
    return <><AdminDashboard user={user} Header={Header} scannedStudent={scannedStudent} onClearScan={clearScan} onScanResolved={setScannedStudent} onOpenVerify={openVerify} />{scanBannerError}</>;
  }
  if (user.roles.includes('Administrative Office Personnel')) {
    return <><StaffDashboard user={user} scannedStudent={scannedStudent} onClearScan={clearScan} onScanResolved={setScannedStudent} onOpenVerify={openVerify} />{scanBannerError}</>;
  }
  if (user.roles.includes('Instructor / Faculty Member')) {
    return <><InstructorDashboard user={user} Header={Header} scannedStudent={scannedStudent} onClearScan={clearScan} onScanResolved={setScannedStudent} onOpenVerify={openVerify} />{scanBannerError}</>;
  }
  if (user.roles.includes('Student')) {
    return <StudentDashboard user={user} />;
  }
  return <><Header user={user} onLogout={async () => { await api('/api/auth/logout', { method: 'POST' }); window.location.reload(); }} /><main className="page-wrap"><div className="notice">No workspace is assigned for your current role. Contact your system administrator.</div></main></>;
}
