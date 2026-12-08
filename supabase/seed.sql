-- Local development seed. Fictional data only.
insert into public.question_sets (version, questions) values
  (1, '{"q1":"International trips: purpose and outcome","q2":"Domestic travel split by purpose","q3":"Family member trips","q4":"Wellington accommodation type","q5":"Anything readers should know"}');

insert into public.mps (slug, full_name, party, electorate, official_email) values
  ('example-mp', 'Example MP', 'Example Party', 'Example Electorate', 'example.mp@parliament.govt.nz');
