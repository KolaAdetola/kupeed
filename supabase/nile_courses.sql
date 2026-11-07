-- Nile University programmes. Safe to run more than once: existing courses (and the students who picked
-- them) are left alone, and only missing ones are added. Faculty is left blank for now.
insert into public.courses (campus_id, name)
select c.id, x.name
from public.campuses c,
     (values
       ('Chemical Engineering'),
       ('Civil Engineering'),
       ('Computer Engineering'),
       ('Electrical and Electronics Engineering'),
       ('Information and Communication Engineering'),
       ('Mechanical Engineering'),
       ('Mechatronics Engineering'),
       ('Petroleum and Gas Engineering'),
       ('Accounting'),
       ('Architecture'),
       ('Banking and Finance'),
       ('Biochemistry'),
       ('Biology'),
       ('Biotechnology'),
       ('Broadcasting'),
       ('Building'),
       ('Business Administration'),
       ('Computer Science'),
       ('Criminology and Security Studies'),
       ('Cyber Security'),
       ('Data Science'),
       ('Economics'),
       ('Entrepreneurship'),
       ('Estate Management'),
       ('Film and Multimedia Studies'),
       ('Human Anatomy'),
       ('Human Physiology'),
       ('Industrial Chemistry'),
       ('Information Systems'),
       ('Information Technology'),
       ('Logistics and Supply Chain Management'),
       ('Marketing'),
       ('Mass Communication'),
       ('Medical Laboratory Science'),
       ('Microbiology'),
       ('Nursing Sciences'),
       ('Peace Studies and Conflict Resolution'),
       ('Petroleum Economics and Policy Studies'),
       ('Political Science and International Relations'),
       ('Psychology'),
       ('Public Administration'),
       ('Public Health'),
       ('Quantity Surveying'),
       ('Science Laboratory Technology'),
       ('Sociology'),
       ('Software Engineering'),
       ('Surveying and Geoinformatics'),
       ('Urban and Regional Planning'),
       ('Law'),
       ('Medicine and Surgery')
     ) as x(name)
where c.slug = 'nile'
on conflict (campus_id, name) do nothing;

-- Courses in your database that are NOT in the list above (old placeholders). Nothing is deleted;
-- "students" shows how many picked each, so you can rename or remove them in the Table Editor.
select c.name, count(p.id) as students
from public.courses c
left join public.profiles p on p.course_id = c.id
where c.campus_id = (select id from public.campuses where slug = 'nile')
  and c.name not in ('Chemical Engineering', 'Civil Engineering', 'Computer Engineering', 'Electrical and Electronics Engineering', 'Information and Communication Engineering', 'Mechanical Engineering', 'Mechatronics Engineering', 'Petroleum and Gas Engineering', 'Accounting', 'Architecture', 'Banking and Finance', 'Biochemistry', 'Biology', 'Biotechnology', 'Broadcasting', 'Building', 'Business Administration', 'Computer Science', 'Criminology and Security Studies', 'Cyber Security', 'Data Science', 'Economics', 'Entrepreneurship', 'Estate Management', 'Film and Multimedia Studies', 'Human Anatomy', 'Human Physiology', 'Industrial Chemistry', 'Information Systems', 'Information Technology', 'Logistics and Supply Chain Management', 'Marketing', 'Mass Communication', 'Medical Laboratory Science', 'Microbiology', 'Nursing Sciences', 'Peace Studies and Conflict Resolution', 'Petroleum Economics and Policy Studies', 'Political Science and International Relations', 'Psychology', 'Public Administration', 'Public Health', 'Quantity Surveying', 'Science Laboratory Technology', 'Sociology', 'Software Engineering', 'Surveying and Geoinformatics', 'Urban and Regional Planning', 'Law', 'Medicine and Surgery')
group by c.name
order by c.name;
