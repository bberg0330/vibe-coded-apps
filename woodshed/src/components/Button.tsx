import type { ButtonHTMLAttributes } from 'react'

type Props = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' }

/**
 * A main action (Figma "Button"). At most one primary per screen: it is the
 * lamp, lighting what to do next. Turns compact by itself on a phone held
 * sideways. CSS class: .button
 */
export function Button({ variant = 'primary', ...props }: Props) {
  return <button type="button" className={`button button--${variant}`} {...props} />
}
