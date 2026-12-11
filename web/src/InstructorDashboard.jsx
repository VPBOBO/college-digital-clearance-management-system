import React, { useEffect, useState } from 'react';
import QuickRemarkChips from './QuickRemarkChips.jsx';
import { api } from './api.js';

function InstructorReviewItem({ item, onDecision, busy }) {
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
  const signMode = needsStamp ? 'Signature & Stamp' : 'Signature';
  const badgeLabel = isApproved && needsStamp ? 'Cleared & Stamped' : item.status;
  const decidedDate = item.decided_at ? String(item.decided_at).slice(0, 10) : '';

  return (
    <article className="item-card">
      <div className="item-top">
        <div>
          <span className="code">{item.requirement_code}</span>
          <h3>{item.requirement_name}</h3>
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
        <p className="instructions-note"><b>Recorded remark:</b> {item.latest_remark}</p>
      )}

      <div className="decision-area">
        {item.status === 'Pending' ? (
          showReject ? (
            <div className="reject-box">
              <label>
                Remark (optional)
                <QuickRemarkChips value={remark} onChange={setRemark} disabled={busy} />
                <textarea
                  rows="2"
                  value={remark}
                  onChange={(e) => setRemark(e.target.value)}
                  placeholder="Leave blank or add an optional note for the student…"
                />
              </label>
              <div className="button-row">
                <button
                  className="danger"
                  disabled={busy}
                  onClick={() => onDecision(item.record_id, 'Rejected', remark)}
                >
                  Confirm rejection
                </button>
                <button className="secondary" onClick={() => setShowReject(false)}>Cancel</button>
              </div>
            </div>
          ) : (
            <div className="button-row">
              <button
                className="approve"
                disabled={busy}
                onClick={() => onDecision(item.record_id, 'Approved')}
              >
                {needsStamp ? 'Approve & Stamp' : 'Approve'}
              </button>
              <button className="secondary" disabled={busy} onClick={() => setShowReject(true)}>
                Reject
              </button>
              <button className="quiet" type="button" onClick={toggleHistory}>
                {historyOpen ? 'Hide history' : 'History'}
              </button>
            </div>
          )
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

export default function InstructorDashboard({ user, Header }) {
  const [filter, setFilter] = useState('Pending');
  const [items, setItems] = useState([]);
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
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => { load(); }, [filter]);

  async function decide(recordId, decision, remark) {
    setBusy(true);
    setMessage('');
    setError('');
    try {
      await api(`/api/instructor/review-items/${recordId}/decision`, {
        method: 'POST',
        body: JSON.stringify({ decision, remark })
      });
      setMessage(`Instructor requirement ${decision.toLowerCase()} successfully.`);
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
              Only clearance items assigned directly to you are shown. Completed: {counts.approved + counts.rejected} of {counts.total}.
            </p>
          </div>
          <div className="counter">
            <strong>{counts.pending}</strong>
            <span>Pending · {counts.approved} approved · {counts.rejected} rejected</span>
          </div>
        </div>

        <div className="toolbar">
          <label className="filter-label">
            Show
            <select value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option>Pending</option>
              <option>Approved</option>
              <option>Rejected</option>
              <option>All</option>
            </select>
          </label>
          <button className="secondary" onClick={load} disabled={busy}>Refresh</button>
        </div>

        {message && <div className="notice success">{message}</div>}
        {error && <div className="notice error">{error}</div>}
        {busy && <p className="muted">Loading…</p>}
        {!busy && items.length === 0 && (
          <div className="empty">
            <div className="empty-icon">✓</div>
            <h2>No {filter === 'All' ? 'assigned' : filter.toLowerCase()} items</h2>
            <p className="muted">There are no instructor clearance items matching this filter.</p>
          </div>
        )}

        <section className="item-list">
          {items.map((item) => (
            <InstructorReviewItem key={item.record_id} item={item} onDecision={decide} busy={busy} />
          ))}
        </section>
      </main>
    </>
  );
}
