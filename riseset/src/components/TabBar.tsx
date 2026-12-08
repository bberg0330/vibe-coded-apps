export type Tab = 'today' | 'week' | 'learn' | 'shelf'

/**
 * Bottom navigation (Figma "Tab Bar", Tabs=Four): Today, Week, Learn and Shelf,
 * each 64x44pt, spread across the bar. Translucent surface with a background
 * blur; tab switches are instant. CSS class: .tab-bar
 */
export function TabBar({ active, onChange }: { active: Tab; onChange: (tab: Tab) => void }) {
  return (
    <nav className="tab-bar" aria-label="Main">
      <button type="button" className="tab-bar__item" aria-current={active === 'today' ? 'page' : undefined} onClick={() => onChange('today')}>
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M20 14.5C18.5311 15.1277 16.9079 15.3012 15.3395 14.9983C13.771 14.6954 12.3292 13.9299 11.1997 12.8003C10.0701 11.6708 9.30462 10.229 9.0017 8.66054C8.69878 7.09212 8.87233 5.46892 9.5 4C8.29713 4.51399 7.23865 5.31509 6.41727 6.33314C5.59589 7.35119 5.03668 8.55512 4.78862 9.83946C4.54057 11.1238 4.61123 12.4494 4.99443 13.7001C5.37762 14.9508 6.06165 16.0884 6.98661 17.0134C7.91156 17.9383 9.04922 18.6224 10.2999 19.0056C11.5506 19.3888 12.8762 19.4594 14.1605 19.2114C15.4449 18.9633 16.6488 18.4041 17.6669 17.5827C18.6849 16.7614 19.486 15.7029 20 14.5Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
        </svg>
        <span>Today</span>
      </button>
      <button type="button" className="tab-bar__item" aria-current={active === 'week' ? 'page' : undefined} onClick={() => onChange('week')}>
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M6.5 5H17.5C19.1569 5 20.5 6.34315 20.5 8V17C20.5 18.6569 19.1569 20 17.5 20H6.5C4.84315 20 3.5 18.6569 3.5 17V8C3.5 6.34315 4.84315 5 6.5 5Z" stroke="currentColor" strokeWidth="2" />
          <path d="M3.5 10H20.5M8 3V7M16 3V7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
        <span>Week</span>
      </button>
      <button type="button" className="tab-bar__item" aria-current={active === 'learn' ? 'page' : undefined} onClick={() => onChange('learn')}>
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M12 19.5C14 18 17 17.5 20 18V5C17 4.5 14 5 12 6.5C10 5 7 4.5 4 5V18C7 17.5 10 18 12 19.5ZM12 6.5V19.5" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
        </svg>
        <span>Learn</span>
      </button>
      <button type="button" className="tab-bar__item" aria-current={active === 'shelf' ? 'page' : undefined} onClick={() => onChange('shelf')}>
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M6.5 9H8.5C9.32843 9 10 9.67157 10 10.5V18.5C10 19.3284 9.32843 20 8.5 20H6.5C5.67157 20 5 19.3284 5 18.5V10.5C5 9.67157 5.67157 9 6.5 9Z" stroke="currentColor" strokeWidth="2" />
          <path d="M15.5 5H17.5C18.3284 5 19 5.67157 19 6.5V18.5C19 19.3284 18.3284 20 17.5 20H15.5C14.6716 20 14 19.3284 14 18.5V6.5C14 5.67157 14.6716 5 15.5 5Z" stroke="currentColor" strokeWidth="2" />
          <path d="M3 20.5H21" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
        <span>Shelf</span>
      </button>
    </nav>
  )
}
