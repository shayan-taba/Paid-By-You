select r.period_start, r.version, r.published_at is not null as published,
       count(l.id) as lines,
       count(l.id) filter (where l.amount_cents > 0) as above_zero,
       count(distinct l.mp_id) as mps
from releases r left join expense_lines l on l.release_id = r.id
where r.source = 'parliament' and r.period_start >= '2026-01-01'
group by r.id order by r.period_start, r.version;