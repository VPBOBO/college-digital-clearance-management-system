import React, { useMemo } from 'react';

export function filterReviewItems(items, { search, requirementCode, programName }) {
  const q = (search || '').trim().toLowerCase();
  return items.filter((item) => {
    if (requirementCode && item.requirement_code !== requirementCode) return false;
    if (programName && (item.program_name || '') !== programName) return false;
    if (!q) return true;
    const haystack = [
      item.student_name,
      item.student_number,
      item.program_name,
      item.year_level,
      item.requirement_code,
      item.requirement_name,
      item.office_name
    ].filter(Boolean).join(' ').toLowerCase();
    return haystack.includes(q);
  });
}

export default function ReviewQueueToolbar({
  items,
  statusFilter,
  onStatusChange,
  statusAllLabel,
  search,
  onSearchChange,
  requirementCode,
  onRequirementChange,
  programName,
  onProgramChange,
  onRefresh,
  busy
}) {
  const requirements = useMemo(() => {
    const map = new Map();
    for (const it of items) {
      if (it.requirement_code && !map.has(it.requirement_code)) {
        map.set(it.requirement_code, it.requirement_name || it.requirement_code);
      }
    }
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [items]);

  const programs = useMemo(() => {
    const set = new Set();
    for (const it of items) {
      if (it.program_name) set.add(it.program_name);
    }
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [items]);

  const hasActiveFilters = Boolean(search.trim() || requirementCode || programName);

  function clearFilters() {
    onSearchChange('');
    onRequirementChange('');
    onProgramChange('');
  }

  return (
    <div className="queue-toolbar">
      <div className="toolbar">
        <label className="filter-label">
          Show
          <select value={statusFilter} onChange={(e) => onStatusChange(e.target.value)}>
            <option value="Pending">Pending Review</option>
            <option value="Rejected">Action Required (Deficiencies)</option>
            <option value="Approved">Approved / Cleared</option>
            <option value="All">{statusAllLabel}</option>
          </select>
        </label>

        <input
          type="search"
          className="queue-search"
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Search student name, ID, program, or code…"
          aria-label="Search review queue"
        />

        {requirements.length > 1 && (
          <select
            className="queue-select"
            value={requirementCode}
            onChange={(e) => onRequirementChange(e.target.value)}
            aria-label="Filter by requirement"
          >
            <option value="">All requirements ({requirements.length})</option>
            {requirements.map(([code, name]) => (
              <option key={code} value={code}>{code} · {name}</option>
            ))}
          </select>
        )}

        {programs.length > 1 && (
          <select
            className="queue-select"
            value={programName}
            onChange={(e) => onProgramChange(e.target.value)}
            aria-label="Filter by program"
          >
            <option value="">All programs ({programs.length})</option>
            {programs.map((prog) => (
              <option key={prog} value={prog}>{prog}</option>
            ))}
          </select>
        )}

        {hasActiveFilters && (
          <button type="button" className="secondary" onClick={clearFilters}>
            Clear filters
          </button>
        )}

        <button type="button" className="secondary" onClick={onRefresh} disabled={busy}>
          Refresh
        </button>
      </div>
    </div>
  );
}
