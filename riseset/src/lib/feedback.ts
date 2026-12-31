/** What a Send feedback note is about. Shared by the sheet and the API. */
export const FEEDBACK_TOPICS = ['broken', 'idea', 'other'] as const
export type FeedbackTopic = (typeof FEEDBACK_TOPICS)[number]

/** The longest note the API accepts. */
export const FEEDBACK_MAX = 1000
