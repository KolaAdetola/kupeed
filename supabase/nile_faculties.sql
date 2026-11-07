-- Sets each Nile course's faculty. Safe to run more than once. Run nile_courses.sql first.
update public.courses c
set faculty = x.faculty
from (values
       ('Medical and Health Sciences', 'Medicine and Surgery'),
       ('Medical and Health Sciences', 'Human Anatomy'),
       ('Medical and Health Sciences', 'Human Physiology'),
       ('Medical and Health Sciences', 'Public Health'),
       ('Medical and Health Sciences', 'Nursing Sciences'),
       ('Medical and Health Sciences', 'Medical Laboratory Science'),
       ('Arts and Social Sciences', 'Economics'),
       ('Arts and Social Sciences', 'Political Science and International Relations'),
       ('Arts and Social Sciences', 'Sociology'),
       ('Arts and Social Sciences', 'Criminology and Security Studies'),
       ('Arts and Social Sciences', 'Psychology'),
       ('Arts and Social Sciences', 'Peace Studies and Conflict Resolution'),
       ('Arts and Social Sciences', 'Mass Communication'),
       ('Engineering', 'Civil Engineering'),
       ('Engineering', 'Computer Engineering'),
       ('Engineering', 'Electrical and Electronics Engineering'),
       ('Engineering', 'Mechanical Engineering'),
       ('Engineering', 'Chemical Engineering'),
       ('Engineering', 'Petroleum and Gas Engineering'),
       ('Engineering', 'Mechatronics Engineering'),
       ('Engineering', 'Information and Communication Engineering'),
       ('Environmental Sciences', 'Architecture'),
       ('Environmental Sciences', 'Estate Management'),
       ('Environmental Sciences', 'Urban and Regional Planning'),
       ('Environmental Sciences', 'Building'),
       ('Environmental Sciences', 'Quantity Surveying'),
       ('Management Sciences', 'Accounting'),
       ('Management Sciences', 'Banking and Finance'),
       ('Management Sciences', 'Business Administration'),
       ('Management Sciences', 'Public Administration'),
       ('Management Sciences', 'Marketing'),
       ('Management Sciences', 'Entrepreneurship'),
       ('Science', 'Biology'),
       ('Science', 'Biotechnology'),
       ('Science', 'Biochemistry'),
       ('Science', 'Microbiology'),
       ('Science', 'Industrial Chemistry'),
       ('Computing Studies', 'Computer Science'),
       ('Computing Studies', 'Software Engineering'),
       ('Computing Studies', 'Cyber Security'),
       ('Computing Studies', 'Information Technology'),
       ('Computing Studies', 'Data Science'),
       ('Law', 'Law')
     ) as x(faculty, name), public.campuses k
where k.slug = 'nile' and c.campus_id = k.id and c.name = x.name;

-- Programmes still without a faculty (not in the faculty list you sent): set these by hand in the Table Editor.
select name from public.courses
where campus_id = (select id from public.campuses where slug = 'nile') and faculty is null
order by name;
