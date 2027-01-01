import { useEffect, useRef, type ReactNode } from 'react'

/**
 * A modal bottom sheet (the Why, night and Adjust sheets): a native dialog, so
 * focus is trapped and Esc closes it; focus goes back to the opener afterwards.
 * CSS class: .sheet
 */
export function Sheet({ labelledBy, className = '', onClose, children }: { labelledBy: string; className?: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (!d) return
    const opener = document.activeElement as HTMLElement | null
    if (typeof d.showModal === 'function') d.showModal()
    else d.setAttribute('open', '')
    return () => {
      if (d.open && typeof d.close === 'function') d.close()
      opener?.focus()
    }
  }, [])
  return (
    <dialog ref={ref} className={`sheet ${className}`.trim()} aria-labelledby={labelledBy} onClose={onClose} onCancel={(e) => { e.preventDefault(); onClose() }}>
      <div className="sheet__grabber" aria-hidden="true" />
      {children}
    </dialog>
  )
}
