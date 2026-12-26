-- ScholarHub multi-course access
-- Run this migration once in the Supabase SQL Editor.

insert into public.courses (name, description) values
  ('Bachelor of Education Science', 'Education programme specialising in science subjects.'),
  ('Bachelor of Education Arts', 'Education programme specialising in arts and humanities.'),
  ('Bachelor of Computer Science', 'Computer science and software development programme.'),
  ('Bachelor of Arts in Literature', 'Literature, language and humanities programme.'),
  ('Bachelor of Arts', 'Arts and humanities programme.'),
  ('Bachelor of Commerce', 'Business, accounting and commerce programme.'),
  ('Bachelor of Science', 'General science programme.'),
  ('Bachelor of Business Information Technology', 'Business and information technology programme.'),
  ('Diploma in Information Technology', 'Information technology diploma programme.')
on conflict (name) do nothing;

alter table public.profiles
  add column if not exists course_id uuid references public.courses(id);

alter table public.materials
  add column if not exists course_id uuid references public.courses(id) on delete cascade;

-- Link existing student profiles to the matching course.
update public.profiles p
set course_id = c.id
from public.courses c
where p.course_id is null
  and lower(c.name) = lower(
    case lower(trim(regexp_replace(coalesce(p.course_name, ''), '[[:space:]]+', ' ', 'g')))
      when 'education science' then 'Bachelor of Education Science'
      when 'education arts' then 'Bachelor of Education Arts'
      when 'computer science' then 'Bachelor of Computer Science'
      when 'literature' then 'Bachelor of Arts in Literature'
      else trim(regexp_replace(coalesce(p.course_name, ''), '[[:space:]]+', ' ', 'g'))
    end
  );

-- Existing ScholarHub resources were published for the original Education Science audience.
update public.materials
set course_id = (select id from public.courses where name = 'Bachelor of Education Science')
where course_id is null;

-- Keep the signup-created profile's course ID in sync with the course selected at registration.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_email text := lower(coalesce(new.email, ''));
  v_course_name text := nullif(new.raw_user_meta_data ->> 'course', '');
  v_course_id uuid;
begin
  select c.id into v_course_id
  from public.courses c
  where lower(c.name) = lower(coalesce(v_course_name, ''));

  insert into public.profiles (id, full_name, email, course_name, course_id, year_of_study, role)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'full_name', ''), nullif(v_email, ''), 'Student'),
    v_email,
    v_course_name,
    v_course_id,
    case
      when coalesce(new.raw_user_meta_data ->> 'year_of_study', '') ~ '^[0-9]+$'
        then (new.raw_user_meta_data ->> 'year_of_study')::integer
      when coalesce(new.raw_user_meta_data ->> 'year_of_study', '') ~* '^year [0-9]+$'
        then substring(new.raw_user_meta_data ->> 'year_of_study' from '[0-9]+')::integer
      else null
    end,
    case when v_email = 'ebeitimothy19@gmail.com' then 'admin' else 'student' end
  )
  on conflict (id) do update set
    email = excluded.email,
    course_name = coalesce(public.profiles.course_name, excluded.course_name),
    course_id = coalesce(public.profiles.course_id, excluded.course_id);
  return new;
end;
$$;

-- Preserve the original library contents while requiring a course on new uploads.
alter table public.materials alter column course_id set not null;


-- Enforce course isolation at the database layer as well as in the API.
drop policy if exists "Authenticated read materials" on public.materials;
create policy "Authenticated read materials" on public.materials
for select to authenticated
using (
  public.is_scholarhub_admin()
  or course_id = (select p.course_id from public.profiles p where p.id = auth.uid())
);
