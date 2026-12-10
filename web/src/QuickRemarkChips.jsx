const QUICK_REMARKS = [
  'Incomplete requirements',
  'Missing submission',
  'Pending verification',
  'Please coordinate with reviewer'
];

export default function QuickRemarkChips({ value, onChange, disabled }) {
  return (
    <div className="quick-chips" role="group" aria-label="Quick optional remarks">
      {QUICK_REMARKS.map((preset) => {
        const active = value.trim() === preset;
        return (
          <button
            key={preset}
            type="button"
            disabled={disabled}
            className={`chip-btn${active ? ' active' : ''}`}
            onClick={() => onChange(active ? '' : preset)}
          >
            {preset}
          </button>
        );
      })}
    </div>
  );
}
