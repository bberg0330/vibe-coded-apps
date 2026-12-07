import type { ButtonHTMLAttributes } from 'react'

/** Full-width action button (Figma "Button"). Primary for the main action, Secondary for alternatives. CSS class: .button */
export function Button({ variant = 'primary', className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' }) {
  return <button type="button" className={`button button--${variant} ${className}`.trim()} {...props} />
}

/** Text-only action with a 44pt tap target (e.g. "Use a different email"). CSS class: .text-button */
export function TextButton({ className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className={`text-button ${className}`.trim()} {...props} />
}
