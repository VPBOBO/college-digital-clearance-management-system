import React, { useEffect, useMemo, useState } from 'react';
import QuickRemarkChips from './QuickRemarkChips.jsx';
import { api } from './api.js';
import AdminDashboard from './AdminDashboard.jsx';
import InstructorDashboard from './InstructorDashboard.jsx';

function Login({ onLogin }) {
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
      <p className="tiny">Demo accounts are created by the local seed command. The generated password is printed once in that terminal.</p>
    </section>
  </main>;
}

function Header({ user, onLogout, roleBadge = 'Portal' }) {
  return <header className="topbar">
    <div className="brand"><span className="brand-mark small">C</span><div><b>CDCMS</b><small>{roleBadge}</small></div></div>
    <div className="user-area"><span>{user.displayName}</span><button className="quiet" onClick={onLogout}>Sign out</button></div>
  </header>;
}

function ReviewItem({ item, onDecision, busy }) {
  const [remark, setRemark] = useState('');
  const [showReject, setShowReject] = useState(false);
  const needsStamp = (item.requirement_instructions || '').toLowerCase().includes('stamp');
  const isApproved = item.status === 'Approved';
  const isActionRequired = item.status === 'Rejected';
  const signMode = needsStamp ? 'Signature & Stamp' : 'Signature';
  const badgeLabel = isApproved && needsStamp ? 'Cleared & Stamped' : isActionRequired ? 'Action Required' : item.status;
  const decidedDate = item.decided_at ? String(item.decided_at).slice(0, 10) : '';
  return <article className="item-card">
    <div className="item-top">
      <div><span className="code">{item.requirement_code}</span><h3>{item.requirement_name}</h3></div>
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

function StaffDashboard({ user }) {
  const [filter, setFilter] = useState('Pending');
  const [items, setItems] = useState([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function load() {
    setBusy(true); setError('');
    try { const result = await api(`/api/staff/review-items?status=${filter}`); setItems(result.items); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  useEffect(()=>{load();},[filter]);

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
      <div className="page-heading"><div><p className="eyebrow">OFFICE REVIEW WORKSPACE</p><h1>Review requirements</h1><p className="muted">Approve cleared students, or flag a deficiency so they know what to settle before you approve them.</p></div><div className="counter"><strong>{pendingCount}</strong><span>{filter==='Pending'?'Pending in this view':'Pending shown'}</span></div></div>
      <div className="toolbar"><label className="filter-label">Show<select value={filter} onChange={e=>setFilter(e.target.value)}><option value="Pending">Pending Review</option><option value="Rejected">Action Required (Deficiencies)</option><option value="Approved">Approved / Cleared</option><option value="All">All Requirements</option></select></label><button className="secondary" onClick={load} disabled={busy}>Refresh</button></div>
      {message && <div className="notice success">{message}</div>}
      {error && <div className="notice error">{error}</div>}
      {busy && <p className="muted">Loading…</p>}
      {!busy && items.length===0 && <div className="empty"><div className="empty-icon">✓</div><h2>No {filterLabel} items</h2><p className="muted">There are no items matching this filter for your office assignment.</p></div>}
      <section className="item-list">{items.map(item=><ReviewItem key={item.record_id} item={item} onDecision={decide} busy={busy} />)}</section>
    </main>
  </>;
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
      <section className="student-requests">{requests.map(request=><article className="request-card" key={request.requestId}>
        <div className="request-heading"><div><span className="eyebrow">{request.academicPeriod}</span><h2>Clearance #{request.requestId}</h2></div><div className="request-actions"><button type="button" className="secondary no-print" onClick={()=>window.print()}>Print form</button><span className={`status ${request.completion.isComplete?'approved':(request.completion.mandatoryRejected>0?'rejected':'pending')}`}>{request.completion.displayLabel}</span></div></div>
        {request.student && <dl className="student-form-meta">
          <div><dt>Name</dt><dd>{request.student.fullName || '—'}</dd></div>
          <div><dt>ID Number</dt><dd>{request.student.studentNumber || '—'}</dd></div>
          <div><dt>Course / Year Level</dt><dd>{[request.student.programCode || request.student.programName, request.student.yearLevel].filter(Boolean).join(' · ') || '—'}</dd></div>
          <div><dt>Contact No.</dt><dd>{request.student.contactNumber || '—'}</dd></div>
          <div><dt>Semester / School Year</dt><dd>{request.academicPeriod || '—'}</dd></div>
        </dl>}
        <div className="progress-line"><span style={{width:`${request.completion.mandatoryTotal ? request.completion.mandatoryApproved/request.completion.mandatoryTotal*100 : 0}%`}} /></div>
        <p className="muted small-text">{request.completion.mandatoryApproved} of {request.completion.mandatoryTotal} mandatory requirements approved</p>
        {request.completion.mandatoryRejected > 0 && <div className="notice error" style={{margin:'0.75rem 0'}}>
          <b>Action Required ({request.completion.mandatoryRejected} {request.completion.mandatoryRejected === 1 ? 'item' : 'items'}):</b> Settle the highlighted requirement(s) below with the listed office or instructor. Once resolved, they will update your status to <b>Approved</b> here.
        </div>}
        {request.requirements.map(item=>{
          const needsStamp = /stamp/i.test(item.instructions || '');
          const signMode = needsStamp ? 'Signature & Stamp' : 'Signature';
          const isActionRequired = item.status === 'Rejected';
          const statusKey = item.status.toLowerCase();
          const badgeText = item.status==='Approved'&&needsStamp ? 'Cleared & Stamped' : isActionRequired ? 'Action Required' : item.status;
          return <div className={`student-item${isActionRequired ? ' student-item-action' : ''}`} key={`${item.responsibilityType??'OFFICE'}-${item.recordId}`}>
            <div>
              <b>{item.requirementName}</b>
              <small>{item.requirementCode}{item.isMandatory?' · Mandatory':' · Optional'}{item.responsibleParty?` · ${item.responsibilityType==='INSTRUCTOR'?'Instructor':'Office'}: ${item.responsibleParty}`:''}{item.decidedAt?` · ${new Date(item.decidedAt).toLocaleDateString()}`:''}</small>
              {item.instructions && <small className="instructions-note">{item.instructions}</small>}
              {isActionRequired ? (
                <small className="remark">
                  <b>What to settle:</b> {item.remark || `Coordinate with ${item.responsibleParty || 'this office/instructor'} to clear this requirement.`} — Once settled, they will mark this item Approved here.
                </small>
              ) : (
                item.remark && <small className="remark">Reviewer note: {item.remark}</small>
              )}
            </div>
            <div className="item-signoff">
              <span className="print-sign-line">{item.status==='Approved'?`${badgeText} · ${signMode}`:signMode}</span>
              <span className={`status ${statusKey}`}>{badgeText}</span>
            </div>
          </div>;
        })}
      </article>)}</section>
    </main>
  </>;
}

export default function App() {
  const [user,setUser] = useState(null);
  const [checking,setChecking] = useState(true);
  const [loadError,setLoadError] = useState('');
  async function loadUser() {
    try { const result=await api('/api/me');setUser(result.user);setLoadError(''); }
    catch(e){ if(e.status!==401) setLoadError(e.message); setUser(null); }
    finally{setChecking(false);}
  }
  useEffect(()=>{loadUser();},[]);
  if(checking) return <main className="loading">Connecting to CDCMS…</main>;
  if(!user) return <><Login onLogin={loadUser}/>{loadError&&<div className="floating-error">{loadError}</div>}</>;
  if(user.roles.includes('System Administrator')) return <AdminDashboard user={user} Header={Header} />;
  if(user.roles.includes('Administrative Office Personnel')) return <StaffDashboard user={user}/>;
  if(user.roles.includes('Instructor / Faculty Member')) return <InstructorDashboard user={user} Header={Header}/>;
  if(user.roles.includes('Student')) return <StudentDashboard user={user}/>;
  return <><Header user={user} onLogout={async()=>{await api('/api/auth/logout',{method:'POST'});window.location.reload();}}/><main className="page-wrap"><div className="notice">No workspace is assigned for your current role. Contact your system administrator.</div></main></>;
}
