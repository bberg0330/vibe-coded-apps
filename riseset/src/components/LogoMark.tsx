/** Half sun on a horizon (Figma "Logo Mark"). Colours follow the current mode via --active and --label-primary. */
export function LogoMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <path d="M8 27a16 16 0 0 1 32 0Z" fill="var(--active)" />
      <rect x="2" y="27" width="44" height="3" rx="1.5" fill="var(--label-primary)" />
    </svg>
  )
}
