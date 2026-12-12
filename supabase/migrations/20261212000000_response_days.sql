-- The response window as one setting (no change in behaviour).
--
-- public.response_days() is the number of NZ days an office has to answer. It must match
-- RESPONSE_DAYS in src/lib/data/response-window.ts; src/lib/data/response-window.test.ts checks
-- that. To change the window, change both, in a new migration that redefines this function.
--
-- set_round_deadline() is redefined to read it. The result is the same as before: the end of the
-- 21st NZ day after sending (date + 21 + 1, minus one second). Only rounds sent from now on are
-- affected by the trigger; existing deadlines are not recalculated.

create or replace function public.response_days()
returns integer
language sql
immutable
set search_path = ''
as $$ select 21 $$;

create or replace function public.set_round_deadline()
returns trigger
language plpgsql
as $$
begin
  new.deadline_at := case when new.invited_at is null then null else
    (((new.invited_at at time zone 'Pacific/Auckland')::date + public.response_days() + 1)::timestamp
       at time zone 'Pacific/Auckland') - interval '1 second' end;
  return new;
end;
$$;
