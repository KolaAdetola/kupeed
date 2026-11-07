-- More "question of the day" content: 46 more days of questions, so the Campus tab doesn't run dry.
-- The first migration only scheduled 14 days. Run this in the SQL editor once; running it again adds nothing new.
--
-- It schedules the questions on the days AFTER the last question already scheduled for each campus, so nothing is
-- overwritten and a question is never shown twice in a row. (Answers are final per question, so a repeated question
-- would just show people their old answer.)
--
-- Check what's scheduled:   select for_date, question from public.daily_questions order by for_date;
-- Add your own:             insert into public.daily_questions (campus_id, for_date, question, options)
--                           select id, date '2027-01-15', 'Your question?', array['One', 'Two'] from public.campuses where slug = 'nile';
-- Keep it light: 2 to 4 options, nothing about religion, politics, bodies or money.

with last_day as (
  select c.id as campus_id,
         greatest(coalesce(max(q.for_date), public.campus_today(c.id) - 1), public.campus_today(c.id) - 1) as d
  from public.campuses c
  left join public.daily_questions q on q.campus_id = c.id
  where c.is_active
  group by c.id
),
new_questions(n, question, options) as (
  values
    (1,  'Early lecture or late lecture?',            array['Early', 'Late', 'Neither, please']),
    (2,  'Where do you get your best ideas?',         array['In the shower', 'On a walk', 'In class', 'At 2am']),
    (3,  'Pick a campus snack run:',                  array['Meat pie', 'Puff puff', 'Shawarma', 'Ice cream']),
    (4,  'How do you prepare for exams?',             array['Start early', 'Cram the night before', 'Past questions only', 'Pray']),
    (5,  'Pick a study soundtrack:',                  array['Lo-fi', 'Afrobeats', 'Gospel', 'Nothing']),
    (6,  'Best time to eat?',                         array['Breakfast', 'Lunch', 'Dinner', 'Midnight']),
    (7,  'Hostel or off-campus?',                     array['Hostel', 'Off-campus']),
    (8,  'Which would you rather win?',               array['A free semester of data', 'A free semester of food']),
    (9,  'Your phone is at…',                         array['100%', 'Around half', 'Under 20%', '1% and sprinting']),
    (10, 'Perfect Sunday?',                           array['Church or rest', 'Sports', 'Movies', 'Catching up on work']),
    (11, 'Group chat energy?',                        array['Lurker', 'Meme sender', 'Voice-note sender', 'Muted']),
    (12, 'Favourite campus spot?',                    array['Library', 'Cafeteria', 'Sports field', 'Anywhere with shade']),
    (13, 'Pick one superpower:',                      array['Never late', 'Never tired', 'Never broke', 'Always charged']),
    (14, 'How do you like your plantain?',            array['Fried', 'Roasted', 'Chips', 'Not a fan']),
    (15, 'Best way to say hi?',                       array['A wave', 'A text', 'A joke', 'Eye contact and a smile']),
    (16, 'Your assignment style?',                    array['Done early', 'Done on time', 'Done at the deadline', 'Extension request']),
    (17, 'Which weather suits you?',                  array['Sunny', 'Rainy', 'Harmattan', 'Air-conditioned']),
    (18, 'Movie night pick:',                         array['Comedy', 'Action', 'Romance', 'Nollywood drama']),
    (19, 'How early do you wake up on a free day?',   array['Before 7', 'Around 9', 'Noon', 'Whenever the sun wins']),
    (20, 'A good first meet is…',                     array['Coffee', 'A walk', 'Lunch', 'Studying together']),
    (21, 'Your go-to excuse?',                        array['Network issues', 'Traffic', 'My phone died', 'I never make excuses']),
    (22, 'Cold or hot drink?',                        array['Cold', 'Hot', 'Depends on the day']),
    (23, 'Pick a hobby:',                             array['Football', 'Music', 'Reading', 'Gaming']),
    (24, 'Best campus event?',                        array['Talent show', 'Sports day', 'Cultural day', 'Career fair']),
    (25, 'Planner or spontaneous?',                   array['Planner', 'Spontaneous', 'A bit of both']),
    (26, 'You find ₦1,000. You…',                     array['Buy snacks', 'Save it', 'Top up data', 'Give it back']),
    (27, 'Favourite kind of laugh?',                  array['Silent', 'Loud', 'Snort', 'Can''t stop']),
    (28, 'Bus, bike or walk?',                        array['Bus', 'Bike', 'Walk', 'Wait for a ride']),
    (29, 'Where is your happy place?',                array['By the field', 'In my room', 'With friends', 'At home']),
    (30, 'Pick a pizza topping:',                     array['Chicken', 'Sausage', 'Veggies', 'Plain']),
    (31, 'How do you celebrate good news?',           array['Treat myself', 'Tell everyone', 'Quiet smile', 'Dance']),
    (32, 'Your phone wallpaper is…',                  array['A photo of people', 'A landscape', 'Something funny', 'The default']),
    (33, 'Pick a trip:',                              array['A beach day', 'A road trip', 'A city break', 'A quiet village']),
    (34, 'Which would you rather have?',              array['More time', 'More energy']),
    (35, 'How do you handle a hard week?',            array['Music', 'Friends', 'Sleep', 'Food']),
    (36, 'Team or solo project?',                     array['Team', 'Solo', 'Depends on the team']),
    (37, 'Pick a dessert:',                           array['Cake', 'Ice cream', 'Fruit', 'Skip dessert']),
    (38, 'Texting or calling?',                       array['Texting', 'Calling', 'Voice notes']),
    (39, 'A great weekend morning:',                  array['Sleeping in', 'A run', 'Breakfast out', 'Cartoons']),
    (40, 'Best thing about campus?',                  array['The people', 'The food', 'The quiet corners', 'The events']),
    (41, 'Pick a movie snack:',                       array['Popcorn', 'Chin chin', 'Chips', 'Nothing']),
    (42, 'Which fits you best?',                      array['Early bird', 'Night owl', 'Somewhere between']),
    (43, 'Study snack of choice:',                    array['Biscuits', 'Fruit', 'Groundnuts', 'Coffee']),
    (44, 'Pick a game:',                              array['Ludo', 'Chess', 'FIFA', 'Card games']),
    (45, 'How do you feel about surprises?',          array['Love them', 'Like them', 'Prefer a heads-up', 'No, thanks']),
    (46, 'Your ideal group size?',                    array['Just two', 'A small circle', 'A big crowd'])
)
insert into public.daily_questions (campus_id, for_date, question, options)
select l.campus_id, l.d + q.n, q.question, q.options
from last_day l cross join new_questions q
-- A question that's already scheduled (from an earlier run of this file) is skipped, so running it twice adds nothing.
where not exists (select 1 from public.daily_questions x where x.campus_id = l.campus_id and x.question = q.question)
on conflict (campus_id, for_date) do nothing;
