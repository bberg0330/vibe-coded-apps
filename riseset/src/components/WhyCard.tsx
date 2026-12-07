/** Plain-language reason for this routine (Figma "Why Card"). Two sentences, no jargon. CSS class: .why-card */
export function WhyCard({ title, body }: { title: string; body: string }) {
  return (
    <section className="why-card" aria-label={title}>
      <h2 className="headline why-card__title">{title}</h2>
      <p className="subheadline why-card__body">{body}</p>
    </section>
  )
}
