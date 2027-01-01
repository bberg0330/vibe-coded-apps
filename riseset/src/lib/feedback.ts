/** What a Send feedback note is about. Shared by the sheet and the API. */
export const FEEDBACK_TOPICS = ['broken', 'idea', 'other'] as const
export type FeedbackTopic = (typeof FEEDBACK_TOPICS)[number]

/** The two check-ins, after a tester's first and fourth week. */
export const CHECKIN_KINDS = ['week1', 'week4'] as const
export type CheckinKind = (typeof CHECKIN_KINDS)[number]

/** How disappointed a tester would be without Riseset. */
export const WOULD_MISS = ['very', 'somewhat', 'not'] as const
export type WouldMiss = (typeof WOULD_MISS)[number]

/** The longest note the API accepts. */
export const FEEDBACK_MAX = 1000
