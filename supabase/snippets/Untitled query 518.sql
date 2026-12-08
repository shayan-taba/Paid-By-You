insert into office_members (user_id, mp_id, role)
select u.id, m.id, 'mp' from auth.users u, mps m
where u.email = 'shayanog2008@gmail.com' and m.slug = 'example-mp';
