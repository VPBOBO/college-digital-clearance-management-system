import React, { useMemo, useState } from 'react';
import { api } from './api.js';

export default function AdminBulkAssignCard({ data, onChanged, onError }) {
  const [templateId, setTemplateId] = useState('');
  const [programFilter, setProgramFilter] = useState('');
  const [yearFilter, setYearFilter] = useState('');
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [busy, setBusy] = useState(false);

  const activeProfiles = useMemo(
    () => data.studentProfiles.filter((sp) => sp.is_active && sp.user_is_active),
    [data.studentProfiles]
  );

  const yearLevels = useMemo(() => {
    const set = new Set();
    for (const sp of activeProfiles) {
      if (sp.year_level) set.add(sp.year_level);
    }
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [activeProfiles]);

  const filteredProfiles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeProfiles.filter((sp) => {
      if (programFilter && String(sp.program_id) !== programFilter) return false;
      if (yearFilter && (sp.year_level || '') !== yearFilter) return false;
      if (!q) return true;
      return `${sp.student_number} ${sp.full_name} ${sp.program_code} ${sp.username}`.toLowerCase().includes(q);
    });
  }, [activeProfiles, programFilter, yearFilter, search]);

  const visibleSelectedIds = useMemo(
    () => filteredProfiles.filter((sp) => selectedIds.has(sp.id)).map((sp) => sp.id),
    [filteredProfiles, selectedIds]
  );
  const allVisibleSelected = filteredProfiles.length > 0 && visibleSelectedIds.length === filteredProfiles.length;

  function toggleOne(id) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAllVisible() {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        for (const sp of filteredProfiles) next.delete(sp.id);
      } else {
        for (const sp of filteredProfiles) next.add(sp.id);
      }
      return next;
    });
  }

  async function submitBulk(e) {
    e.preventDefault();
    if (!templateId || visibleSelectedIds.length === 0) return;
    setBusy(true);
    onError('');
    try {
      const res = await api('/api/admin/clearance-assignments/bulk', {
        method: 'POST',
        body: JSON.stringify({
          templateId: Number(templateId),
          studentProfileIds: visibleSelectedIds
        })
      });
      setSelectedIds(new Set());
      const alreadyNote = res.alreadyAssignedCount > 0 ? ` (${res.alreadyAssignedCount} already assigned)` : '';
      await onChanged(`Bulk assigned clearance to ${res.createdCount} student(s)${alreadyNote}.`);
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
          <h3>Bulk Clearance Template Assignment</h3>
          <p className="muted small-text" style={{ margin: '4px 0 0' }}>
            Filter active students by program, year level, or search, then assign a clearance template to all selected students at once.
          </p>
        </div>
        <span className="pill-count">{filteredProfiles.length} active</span>
      </div>

      <form onSubmit={submitBulk}>
        <div className="inline-form" style={{ marginBottom: 10 }}>
          <select value={templateId} onChange={(e) => setTemplateId(e.target.value)} required disabled={busy}>
            <option value="">Select clearance template…</option>
            {data.clearanceTemplates.filter((t) => t.is_active).map((ct) => (
              <option key={ct.id} value={ct.id}>{ct.code} — {ct.name} ({ct.academic_period_code})</option>
            ))}
          </select>
          <select value={programFilter} onChange={(e) => setProgramFilter(e.target.value)} disabled={busy}>
            <option value="">All programs</option>
            {data.programs.filter((p) => p.is_active).map((p) => (
              <option key={p.id} value={p.id}>{p.code} — {p.name}</option>
            ))}
          </select>
          {yearLevels.length > 0 && (
            <select value={yearFilter} onChange={(e) => setYearFilter(e.target.value)} disabled={busy}>
              <option value="">All year levels</option>
              {yearLevels.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          )}
          <input
            type="search"
            placeholder="Filter student name or ID…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            disabled={busy}
          />
        </div>

        <div className="bulk-bar" style={{ marginBottom: 10 }}>
          <label className="check-inline">
            <input
              type="checkbox"
              checked={allVisibleSelected}
              disabled={busy || filteredProfiles.length === 0}
              onChange={toggleAllVisible}
            />
            Select all visible ({filteredProfiles.length})
          </label>
          <div className="bulk-bar-actions">
            {visibleSelectedIds.length > 0 && (
              <button type="button" className="secondary compact" disabled={busy} onClick={() => setSelectedIds(new Set())}>
                Clear
              </button>
            )}
            <button
              type="submit"
              className="primary compact"
              disabled={busy || !templateId || visibleSelectedIds.length === 0}
            >
              Assign Template to Selected ({visibleSelectedIds.length})
            </button>
          </div>
        </div>
      </form>

      <div className="table-scroll" style={{ maxHeight: 260 }}>
        <table className="admin-table">
          <thead>
            <tr><th style={{ width: 36 }}></th><th>Student #</th><th>Full Name</th><th>Program</th><th>Year Level</th></tr>
          </thead>
          <tbody>
            {filteredProfiles.map((sp) => (
              <tr key={sp.id}>
                <td>
                  <input
                    type="checkbox"
                    checked={selectedIds.has(sp.id)}
                    onChange={() => toggleOne(sp.id)}
                    aria-label={`Select ${sp.full_name}`}
                  />
                </td>
                <td><code>{sp.student_number}</code></td>
                <td>{sp.full_name}</td>
                <td>{sp.program_code}</td>
                <td>{sp.year_level || '—'}</td>
              </tr>
            ))}
            {filteredProfiles.length === 0 && (
              <tr><td colSpan={5} className="muted">No active student profiles match the current filters.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
