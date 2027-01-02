type IconProps = { className?: string }

/** The app is listening. Takes its colour from the text around it. */
export function MicrophoneIcon({ className }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 40 40" fill="none" aria-hidden="true">
      <path
        d="M9.16666 19.1667C9.16666 22.0398 10.308 24.7953 12.3397 26.827C14.3713 28.8586 17.1268 30 20 30M20 30C22.8732 30 25.6287 28.8586 27.6603 26.827C29.692 24.7953 30.8333 22.0398 30.8333 19.1667M20 30V35.8333M20 5C21.3261 5 22.5978 5.52678 23.5355 6.46447C24.4732 7.40215 25 8.67392 25 10V20C25 21.3261 24.4732 22.5979 23.5355 23.5355C22.5978 24.4732 21.3261 25 20 25C18.6739 25 17.4021 24.4732 16.4645 23.5355C15.5268 22.5979 15 21.3261 15 20V10C15 8.67392 15.5268 7.40215 16.4645 6.46447C17.4021 5.52678 18.6739 5 20 5Z"
        stroke="currentColor"
        strokeWidth="4.33333"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/** The on-screen piano is ready to play. Takes its colour from the text around it. */
export function PianoIcon({ className }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 40 40" fill="none" aria-hidden="true">
      <path
        d="M15.2834 21.6665V30.8332M24.7167 21.6665V30.8332M5.83337 9.1665H34.1667V30.8332H5.83337V9.1665Z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M12.7833 9.1665H17.7833V21.6665H12.7833V9.1665ZM22.2167 9.1665H27.2167V21.6665H22.2167V9.1665Z"
        fill="currentColor"
      />
    </svg>
  )
}

/** Points down at what to play. Takes its colour from the text around it. */
export function PointerIcon({ className }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 22 16" aria-hidden="true">
      <path d="M0 0H22L11 16L0 0Z" fill="currentColor" />
    </svg>
  )
}

/** Right, or in tune. Takes its colour from the text around it. */
export function CheckIcon({ className }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 40 40" fill="none" aria-hidden="true">
      <path
        d="M6.66666 20.8333L15.8333 30L33.3333 10.8333"
        stroke="currentColor"
        strokeWidth="4.33333"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/** Wrong. Takes its colour from the text around it. */
export function CrossIcon({ className }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 40 40" fill="none" aria-hidden="true">
      <path
        d="M10 10L30 30M30 10L10 30"
        stroke="currentColor"
        strokeWidth="4.33333"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/** Goes after a letter in large type: neither of the app's fonts has a ♯. Takes its colour from the text around it. */
export function SharpSign({ className }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 30 84" fill="none" aria-hidden="true">
      <path d="M9 7.2V81.6M21 2.4V76.8" stroke="currentColor" strokeWidth="3.9" />
      <path d="M0.9 33.6L29.1 22.8V33L0.9 43.8ZM0.9 58.2L29.1 47.4V57.6L0.9 68.4Z" fill="currentColor" />
    </svg>
  )
}

/** A phone being turned from upright to sideways. */
export function PhoneTurningPicture() {
  return (
    <svg width="220" height="150" viewBox="0 0 220 150" fill="none" aria-hidden="true">
      <path
        d="M19.4065 12.9106C20.8214 12.3238 22.3729 12 24 12H27.5M12.9106 19.4065C12.3238 20.8214 12 22.3729 12 24V28.25M12 36.75V45.25M12 53.75V62.25M12 70.75V79.25M12 87.75V96.25M12 104.75V113.25M12 121.75V126C12 127.627 12.3238 129.179 12.9106 130.593M19.4065 137.089C20.8214 137.676 22.3729 138 24 138H27.5M34.5 138H41.5M48.5 138H55.5M62.5 138H66C67.6271 138 69.1786 137.676 70.5935 137.089M77.0894 130.593C77.6762 129.179 78 127.627 78 126V121.75M78 113.25V104.75M78 96.25V87.75M78 79.25V70.75M78 62.25V53.75M78 45.25V36.75M78 28.25V24C78 22.3729 77.6762 20.8214 77.0894 19.4065M70.5935 12.9106C69.1786 12.3238 67.6271 12 66 12H62.5M55.5 12H48.5M41.5 12H34.5"
        stroke="var(--control-outline)"
        strokeWidth="3"
      />
      <path
        d="M104 72H206C212.627 72 218 77.3726 218 84V126C218 132.627 212.627 138 206 138H104C97.3726 138 92 132.627 92 126V84C92 77.3726 97.3726 72 104 72Z"
        stroke="var(--accent-lamp)"
        strokeWidth="5"
      />
      <path
        d="M96 22C128 18 152 30 160 56M168 43L160 56L148 47"
        stroke="var(--accent-lamp)"
        strokeWidth="5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
