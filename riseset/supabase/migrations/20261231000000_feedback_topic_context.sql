-- Send feedback: what a note is about, plus the non-personal context sent with it
-- (screen, app version, user agent, Morning/Night, installed or not).
alter table public.feedback add column topic text check (topic in ('broken', 'idea', 'other'));
alter table public.feedback add column context jsonb not null default '{}'::jsonb;
alter table public.feedback add constraint feedback_topic_only_on_notes check (topic is null or kind = 'note');
