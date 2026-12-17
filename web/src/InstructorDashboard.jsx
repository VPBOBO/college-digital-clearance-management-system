import { extractVerifyCode, resolveStudentFromQr } from './qrScan.js';
import React, { useEffect, useMemo, useState } from 'react';
import QuickRemarkChips from './QuickRemarkChips.jsx';
import ReviewQueueToolbar, { filterReviewItems } from './ReviewQueueToolbar.jsx';
import { api } from './api.js';

function InstructorReviewItem({ item, onDecision, busy, selectable, selected, onToggleSelect }) {
  const [remark, setRemark] = useState('');
  const [showReject, setShowReject] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [history, setHistory] = useState(null);
  const [historyBusy, setHistoryBusy] = useState(false);
  const [historyError, setHistoryError] = useState('');

  async function toggleHistory() {
    if (historyOpen) {
      setHistoryOpen(false);
      return;
    }
    setHistoryOpen(true);
    if (history !== null) return;
    setHistoryBusy(true);
    setHistoryError('');
    try {
      const res = await api(`/api/instructor/review-items/${item.record_id}`);
      setHistory(res.history ?? []);
    } catch (e) {
      setHistoryError(e.message);
    } finally {
      setHistoryBusy(false);
    }
  }

  const needsStamp = (item.requirement_instructions || '').toLowerCase().includes('stamp');
  const isApproved = item.status === 'Approved';
  const isActionRequired = item.status === 'Rejected';
  const signMode = needsStamp ? 'Signature & Stamp' : 'Signature';
  const badgeLabel = isApproved && needsStamp ? 'Cleared & Stamped' : isActionRequired ? 'Action Required' : item.status;
  const decidedDate = item.decided_at ? String(item.decided_at).slice(0, 10) : '';

  return (
    <article className={`item-card${selected ? ' selected' : ''}`}>
      <div className="item-top">
        <div className="item-head-left">
          {selectable && (
            <input
              type="checkbox"
              className="bulk-check"
              checked={selected}
              disabled={busy}
              onChange={() => onToggleSelect(item.record_id)}
              aria-label={`Select ${item.student_name} - ${item.requirement_name}`}
            />
          )}
          <div>
            <span className="code">{item.requirement_code}</span>
            <h3>{item.requirement_name}</h3>
          </div>
        </div>
        <span className={`status ${item.status.toLowerCase()}`}>{badgeLabel}</span>
      </div>

      {item.requirement_instructions && (
        <p className="instructions-note"><b>Instructions:</b> {item.requirement_instructions}</p>
      )}

      <div className="item-meta">
        <span>
          <small>Student</small>
          <b>{item.student_name}</b>
          <small>{[item.student_number, item.program_name, item.year_level].filter(Boolean).join(' · ')}</small>
          {item.contact_number && <small>Contact: {item.contact_number}</small>}
        </span>
        <span>
          <small>Academic period</small>
          <b>{item.academic_period}</b>
        </span>
        <span>
          <small>Sign-off ({item.is_mandatory ? 'Mandatory' : 'Optional'})</small>
          <b>{isApproved ? `Signed (${signMode})` : signMode}</b>
          {decidedDate && <small>Decided: {decidedDate}</small>}
        </span>
      </div>

      {item.latest_remark && (
        <p className={`instructions-note${isActionRequired ? ' deficiency-callout' : ''}`}>
          <b>{isActionRequired ? 'Deficiency note:' : 'Recorded note:'}</b> {item.latest_remark}
        </p>
      )}

      <div className="decision-area">
        {item.status === 'Pending' ? (
          showReject ? (
            <div className="reject-box">
              <label>
                What does the student need to complete? (optional)
                <small className="muted" style={{ display: 'block', marginTop: '2px', marginBottom: '6px' }}>
                  The student will see this note and you can approve the item once they submit or resolve it.
                </small>
                <QuickRemarkChips value={remark} onChange={setRemark} disabled={busy} />
                <textarea
                  rows="2"
                  value={remark}
                  onChange={(e) => setRemark(e.target.value)}
                  placeholder="e.g., Submit missing lab sheet, final project, or exam requirement…"
                />
              </label>
              <div className="button-row">
                <button
                  className="danger"
                  disabled={busy}
                  onClick={() => onDecision(item.record_id, 'Rejected', remark, 'Pending')}
                >
                  Mark Action Required
                </button>
                <button className="secondary" onClick={() => setShowReject(false)}>Cancel</button>
              </div>
            </div>
          ) : (
            <div className="button-row">
              <button
                className="approve"
                disabled={busy}
                onClick={() => onDecision(item.record_id, 'Approved', undefined, 'Pending')}
              >
                {needsStamp ? 'Approve & Stamp' : 'Approve'}
              </button>
              <button className="secondary" disabled={busy} onClick={() => setShowReject(true)}>
                Flag Deficiency
              </button>
              <button className="quiet" type="button" onClick={toggleHistory}>
                {historyOpen ? 'Hide history' : 'History'}
              </button>
            </div>
          )
        ) : isActionRequired ? (
          <div className="resolve-box">
            <p className="muted small-text" style={{ margin: '0 0 8px 0' }}>
              On hold for student action. Once the student completes this requirement, approve it below to clear them.
            </p>
            <div className="button-row">
              <button
                className="approve"
                disabled={busy}
                onClick={() => onDecision(item.record_id, 'Approved', null, 'Rejected')}
              >
                {needsStamp ? 'Resolve & Stamp' : 'Resolve & Approve'}
              </button>
              <button className="secondary" type="button" onClick={toggleHistory}>
                {historyOpen ? 'Hide decision history' : 'View decision history'}
              </button>
            </div>
          </div>
        ) : (
          <div className="button-row">
            <button className="secondary" type="button" onClick={toggleHistory}>
              {historyOpen ? 'Hide decision history' : 'View decision history'}
            </button>
          </div>
        )}

        {historyOpen && (
          <div className="reject-box" style={{ marginTop: '0.75rem' }}>
            {historyBusy && <p className="muted">Loading history…</p>}
            {historyError && <div className="notice error">{historyError}</div>}
            {!historyBusy && history && history.length === 0 && (
              <p className="muted">No decisions recorded yet.</p>
            )}
            {!historyBusy && history && history.length > 0 && (
              <div className="table-scroll">
                <table className="admin-table">
                  <thead>
                    <tr><th>Time</th><th>Actor</th><th>Transition</th><th>Remark</th></tr>
                  </thead>
                  <tbody>
                    {history.map((ev) => (
                      <tr key={ev.id}>
                        <td><small>{new Date(ev.created_at).toLocaleString()}</small></td>
                        <td>{ev.actor_display_name} <code>({ev.actor_username})</code></td>
                        <td>{ev.previous_status} -&gt; <b>{ev.new_status}</b></td>
                        <td>{ev.remark ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </article>
  );
}

export default function InstructorDashboard({ user, Header, scannedStudent, onClearScan, onScanResolved, onOpenVerify }) {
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
  const [counts, setCounts] = useState({ pending: 0, approved: 0, rejected: 0, total: 0 });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function load() {
    setBusy(true);
    setError('');
    try {
      const result = await api(`/api/instructor/review-items?status=${encodeURIComponent(filter)}`);
      setItems(result.items ?? []);
      setCounts(result.counts ?? { pending: 0, approved: 0, rejected: 0, total: 0 });
      setSelectedIds(new Set());
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => { setRequirementCode(''); setProgramName(''); load(); }, [filter]);

  const filteredItems = useMemo(
    () => filterReviewItems(items, { search, requirementCode, programName }),
    [items, search, requirementCode, programName]
  );
  const selectableItems = useMemo(
    () => filteredItems.filter((x) => (x.status === 'Pending' || x.status === 'Rejected') && x.assignment_is_active !== false),
    [filteredItems]
  );
  const visibleSelectedIds = useMemo(
    () => selectableItems.filter((x) => selectedIds.has(x.record_id)).map((x) => x.record_id),
    [selectableItems, selectedIds]
  );
  const allSelected = selectableItems.length > 0 && visibleSelectedIds.length === selectableItems.length;
  const hasNarrowFilter = Boolean(search.trim() || requirementCode || programName);

  function toggleSelect(recordId) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(recordId)) next.delete(recordId);
      else next.add(recordId);
      return next;
    });
  }

  function toggleSelectAll() {
    setSelectedIds((prev) => {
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
    setBusy(true);
    setMessage('');
    setError('');
    try {
      const res = await api('/api/instructor/review-items/bulk-approve', {
        method: 'POST',
        body: JSON.stringify({ recordIds: visibleSelectedIds })
      });
      const skippedNote = res.skippedCount > 0 ? ` (${res.skippedCount} already approved)` : '';
      setMessage(`Bulk approved ${res.approvedCount} instructor ${res.approvedCount === 1 ? 'requirement' : 'requirements'}${skippedNote}.`);
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function decide(recordId, decision, remark, fromStatus) {
    setBusy(true);
    setMessage('');
    setError('');
    try {
      await api(`/api/instructor/review-items/${recordId}/decision`, {
        method: 'POST',
        body: JSON.stringify({ decision, remark })
      });
      if (decision === 'Rejected') {
        setMessage('Marked as Action Required. The student will see your note, and you can approve it under Action Required once resolved.');
      } else if (fromStatus === 'Rejected') {
        setMessage('Deficiency resolved and instructor requirement approved.');
      } else {
        setMessage('Instructor requirement approved successfully.');
      }
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Header
        user={user}
        roleBadge="Instructor Portal"
        onLogout={async () => { await api('/api/auth/logout', { method: 'POST' }); window.location.reload(); }}
      />
      <main className="page-wrap">
        <div className="page-heading">
          <div>
            <p className="eyebrow">INSTRUCTOR REVIEW WORKSPACE</p>
            <h1>Assigned student requirements</h1>
            <p className="muted">
              Filter by student, program, or course code to approve individually or in bulk. Cleared: {counts.approved} of {counts.total}.
            </p>
          </div>
          <div className="counter">
            <strong>{counts.pending}</strong>
            <span>Pending · {counts.rejected} action required · {counts.approved} approved</span>
          </div>
        </div>

        <ReviewQueueToolbar
          items={items}
          statusFilter={filter}
          onStatusChange={setFilter}
          statusAllLabel="All Assigned"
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
        {hasNarrowFilter && (
          <p className="queue-match-note">
            Showing {filteredItems.length} of {items.length} items.
          </p>
        )}

        {selectableItems.length > 0 && (
          <div className="bulk-bar">
            <label className="check-inline">
              <input type="checkbox" checked={allSelected} disabled={busy} onChange={toggleSelectAll} />
              Select all visible ({selectableItems.length})
            </label>
            <div className="bulk-bar-actions">
              {visibleSelectedIds.length > 0 && (
                <button type="button" className="secondary compact" disabled={busy} onClick={() => setSelectedIds(new Set())}>
                  Clear
                </button>
              )}
              <button type="button" className="approve compact" disabled={busy || visibleSelectedIds.length === 0} onClick={bulkApprove}>
                Approve Selected ({visibleSelectedIds.length})
              </button>
            </div>
          </div>
        )}

        {message && <div className="notice success">{message}</div>}
        {error && <div className="notice error">{error}</div>}
        {busy && <p className="muted">Loading…</p>}
        {!busy && filteredItems.length === 0 && (
          <div className="empty">
            <div className="empty-icon">✓</div>
            <h2>{hasNarrowFilter ? 'No matching items' : `No ${filter === 'All' ? 'assigned' : filter === 'Rejected' ? 'action required' : filter.toLowerCase()} items`}</h2>
            <p className="muted">{hasNarrowFilter ? 'Try clearing the search box or filter dropdowns.' : 'There are no instructor clearance items matching this filter.'}</p>
          </div>
        )}

        <section className="item-list">
          {filteredItems.map((item) => (
            <InstructorReviewItem
              key={item.record_id}
              item={item}
              onDecision={decide}
              busy={busy}
              selectable={(item.status === 'Pending' || item.status === 'Rejected') && item.assignment_is_active !== false}
              selected={selectedIds.has(item.record_id)}
              onToggleSelect={toggleSelect}
            />
          ))}
        </section>
      </main>
    </>
  );
}
