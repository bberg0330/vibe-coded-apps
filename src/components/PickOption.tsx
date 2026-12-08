/**
 * One profile in "Whose pick?": an initial in a round avatar, the name, and a
 * ✓ when selected. Selected fills with --accent. 48px tall. A radio inside the
 * Mark as watched sheet's pick group. Figma: PickOption. .pick-option
 */
export function PickOption({
  name, selected, onSelect,
}: { name: string; selected: boolean; onSelect: () => void }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      className={`pick-option${selected ? ' selected' : ''}`}
      onClick={onSelect}
    >
      <span className="pick-option-avatar" aria-hidden="true">{name.slice(0, 1).toUpperCase()}</span>
      <span>{name}</span>
      {selected && <span aria-hidden="true">✓</span>}
    </button>
  )
}
