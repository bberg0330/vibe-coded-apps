/** A toggle pill: the top bar's profile switcher, Pick for us's length chips. .chip / .chip[aria-pressed="true"] */
export function Chip({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button type="button" className="chip" aria-pressed={active} onClick={onClick}>
      {label}
    </button>
  )
}
