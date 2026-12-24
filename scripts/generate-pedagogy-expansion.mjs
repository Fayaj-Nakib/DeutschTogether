import { writeFileSync } from 'node:fs';
import { transfer } from './a1-transfer-content.mjs';
const q = s => `'${s.replaceAll("'","''")}'`;
const j = v => `${q(JSON.stringify(v))}::jsonb`;
const rows = transfer.map(([unit,title,body,worked,sentence,answer,transcript,lq,lo,passage,rq,ro,writing,speaking,codes,sort=3]) => ({unit,title,sort,codes,exercises:[
  {skill:'grammar',type:'explanation',stage:'teach',prompt:`Before you try: ${title}`,content:{body}},
  {skill:'reading',type:'explanation',stage:'demonstrate',prompt:`Worked example: ${title}`,content:{worked_example:worked,notes:['Read once for meaning. Say the German aloud, then change one detail. Close the model before the independent tasks.']}},
  {skill:'grammar',type:'fill_blank',stage:'guided_practice',prompt:sentence,prompt_en:'Complete the familiar pattern. Then say the whole sentence aloud.',content:{sentence},correct_answer:{accepted:answer==='gern'?['gern','gerne']:[answer]}},
  {skill:'listening',type:'listening_comprehension',stage:'independent_practice',prompt:`Listen: ${title}`,prompt_en:'Listen before opening the transcript. Replay if needed; answer using the new details.',content:{transcript,ttsLang:'de-DE',questions:[{q:lq,options:lo,answerIndex:0}]},code:codes[0]},
  {skill:'reading',type:'reading_comprehension',stage:'independent_practice',prompt:`Read: ${title}`,prompt_en:'Read the new message and find the requested detail.',content:{passage,questions:[{q:rq,options:ro,answerIndex:0}]},code:codes[1]},
  {skill:'writing',type:'writing_prompt',stage:'assessment',prompt:`Write: ${title}`,prompt_en:'Write from memory, without copying the worked example.',content:{instructions:writing,rubric:['Communicates every requested detail','Uses short understandable German sentences or the requested form entries','Checks capital letters on nouns and names']},code:codes[2]},
  {skill:'speaking',type:'speaking_prompt',stage:'assessment',prompt:`Speak: ${title}`,prompt_en:'Try the new situation without reading a script. Intelligibility matters more than accent.',content:{instructions:speaking,rubric:['Completes the communicative task','Can be understood using short phrases','Asks for repetition or checks a detail when needed']},code:codes[3]},
]}));
// Rotate answers so independent evidence cannot be earned by always picking option 1.
for (const r of rows) for(const e of r.exercises) for(const question of e.content.questions??[]) {
  const index = (r.unit + r.sort) % 3;
  const correct = question.options.shift(); question.options.splice(index,0,correct); question.answerIndex=index;
}
const phonics = {unit:0,title:'Sounds and spelling in everyday words',sort:4,codes:['SI7'],exercises:[
 {skill:'pronunciation',type:'explanation',stage:'teach',prompt:'Letters are clues, not English sounds',content:{body:'A letter name is what you say when spelling; its sound in a word can differ. German w usually sounds like English v (Wasser); z is /ts/ (zehn); sch is like English sh (Schule); ei sounds like English eye (mein); ie is a long ee (Sie). After i, ch in ich is a light breath with the tongue near the roof of the mouth; after a, o or u it is further back, as in Bach. Listen to whole words. Start with two contrasts today, then revisit the others.'}},
 {skill:'pronunciation',type:'explanation',stage:'demonstrate',prompt:'Umlauts, ß and capitals',content:{body:'For ü, start with an ee tongue position and round your lips; for ö, start with an eh position and round your lips. Ä is a front vowel, often like the e in bed (length and regional pronunciation vary). Umlauts change words: schon (already), schön (beautiful). ß represents /s/, usually after a long vowel or diphthong; ss normally follows a short vowel: Straße, heißen, Wasser. Swiss standard German uses ss instead of ß. German nouns and sentence beginnings take capitals; polite Sie is also capitalised.',examples:[{de:'Guten Tag. Ich heiße Özlem.',en:'Hello. My name is Özlem.'},{de:'Können Sie das bitte buchstabieren?',en:'Could you spell that, please?'}],notes:['Listen to the example phrases. Repeat in short chunks. An accent is fine if your listener understands.']}},
 {skill:'grammar',type:'multiple_choice',stage:'guided_practice',prompt:'Which spelling is correct?',content:{options:['guten tag.','Guten Tag.','Guten tag.']},correct_answer:{index:1}},
 {skill:'listening',type:'listening_comprehension',stage:'independent_practice',prompt:'Listen for ie and ei',prompt_en:'Listen to the phrase, then choose the word you hear.',content:{transcript:'Sie. Wie heißen Sie?',ttsLang:'de-DE',questions:[{q:'Which word did you hear first?',options:['sei','Sie','zehn'],answerIndex:1}]},code:'L1'},
 {skill:'listening',type:'listening_comprehension',stage:'independent_practice',prompt:'Listen for the rounded vowel',prompt_en:'Which phrase do you hear? Listen before revealing the transcript.',content:{transcript:'Das ist schön.',ttsLang:'de-DE',questions:[{q:'Choose the phrase.',options:['Das ist schon.','Das ist schön.','Das ist zehn.'],answerIndex:1}]},code:'L1'},
 {skill:'writing',type:'fill_blank',stage:'independent_practice',prompt:'Complete the polite request: Können ___ das bitte wiederholen?',prompt_en:'Write the polite word for you, including its capital letter.',content:{sentence:'Können ___ das bitte wiederholen?'},correct_answer:{accepted:['Sie']},code:'SI7'},
 {skill:'speaking',type:'speaking_prompt',stage:'assessment',prompt:'Introduce yourself and spell a name',prompt_en:'Use a fictional name if you prefer. No need to recite the alphabet.',content:{instructions:'Greet someone, say a name containing an umlaut (for example Özlem), then spell it slowly. Ask your partner to repeat it. Alone: record, pause, listen and retry one unclear sound.',rubric:['Gives a greeting and a name','Spells the chosen name intelligibly','Can request repetition']},code:'SI7'},
 {skill:'vocabulary',type:'flashcard_set',stage:'teach',prompt:'Keep useful sound examples for later',content:{vocabulary_ids:[]}},
]};
rows.push(phonics);
const source = `-- Original A1 foundation and transfer expansion; generated from scripts/a1-transfer-content.mjs.
-- Defines an SQL-operator-only, repeatable update. No learner row is changed.
create or replace function public.apply_a1_pedagogy_updates() returns void
language plpgsql security invoker set search_path=pg_catalog,public as $pedagogy$
declare course uuid; module uuid; lesson uuid; exercise uuid; item jsonb; task jsonb; matches int;
begin
  lock table public.courses,public.modules,public.lessons,public.exercises,public.assessments,public.assessment_questions,public.vocabulary in share row exclusive mode;
  select count(*),min(c.id::text)::uuid into matches,course from public.courses c
    join public.cefr_levels l on l.id=c.cefr_level_id join public.languages g on g.id=l.language_id
    where g.code='de' and l.code='A1';
  if matches <> 1 then raise exception 'Expected exactly one German A1 course, found %',matches; end if;
  for item in select value from jsonb_array_elements(${j(rows)}) loop
    select id into module from public.modules where course_id=course and week_number=(item->>'unit')::int;
    if module is null then raise exception 'Missing module %; run reconciliation first',item->>'unit'; end if;
    select count(*),min(id::text)::uuid into matches,lesson from public.lessons where module_id=module and sort_order=(item->>'sort')::int;
    if matches > 1 then raise exception 'Ambiguous lesson in module %',module; end if;
    if lesson is null then
      insert into public.lessons(module_id,title,description,skill_focus,sort_order,status,estimated_minutes)
      values(module,item->>'title','A short model, guided practice, then new listening, reading and communication tasks. Return tomorrow and change the details.',array['listening','reading','writing','speaking'],(item->>'sort')::int,'published',15) returning id into lesson;
    elsif not exists(select 1 from public.lessons where id=lesson and title=item->>'title') then
      raise exception 'Unrecognised lesson at reserved position %',lesson;
    end if;
    update public.lessons set status='published',estimated_minutes=15,is_optional=false,
      skill_focus=array['listening','reading','writing','speaking'],
      description='A short model, guided practice, then new listening, reading and communication tasks. Return tomorrow and change the details.'
      where id=lesson and (status,estimated_minutes,is_optional,skill_focus,description) is distinct from
        ('published',15,false,array['listening','reading','writing','speaking'],'A short model, guided practice, then new listening, reading and communication tasks. Return tomorrow and change the details.');
    for task in select value from jsonb_array_elements(item->'exercises') with ordinality e(value,n) loop
      select count(*),min(id::text)::uuid into matches,exercise from public.exercises where lesson_id=lesson and prompt=task->>'prompt';
      if matches > 1 then raise exception 'Ambiguous exercise %',task->>'prompt'; end if;
      if exercise is null then
        insert into public.exercises(lesson_id,skill,type,stage,prompt,prompt_en,content,correct_answer,points,sort_order,status)
        values(lesson,task->>'skill',task->>'type',task->>'stage',task->>'prompt',task->>'prompt_en',task->'content',task->'correct_answer',
          case when task->>'type' in ('explanation','flashcard_set') then 0 else 10 end,
          (select ordinality::int from jsonb_array_elements(item->'exercises') with ordinality where value=task),'published') returning id into exercise;
      end if;
      update public.exercises set skill=task->>'skill',type=task->>'type',stage=task->>'stage',
        prompt_en=task->>'prompt_en',content=task->'content',correct_answer=task->'correct_answer',status='published',
        points=case when task->>'type' in ('explanation','flashcard_set') then 0 else 10 end,
        sort_order=(select ordinality::int from jsonb_array_elements(item->'exercises') with ordinality where value=task)
        where id=exercise and type<>'flashcard_set' and
          (skill,type,stage,prompt_en,content,correct_answer,status,points,sort_order) is distinct from
          (task->>'skill',task->>'type',task->>'stage',task->>'prompt_en',task->'content',task->'correct_answer','published',
           case when task->>'type' in ('explanation','flashcard_set') then 0 else 10 end,
           (select ordinality::int from jsonb_array_elements(item->'exercises') with ordinality where value=task));
      update public.exercises set status='published' where id=exercise and status<>'published';
      if task ? 'code' then
        insert into public.exercise_competencies(exercise_id,competency_id,is_primary)
        select exercise,id,true from public.competencies where code=task->>'code' on conflict do nothing;
      end if;
      if task->>'skill'='grammar' and task->>'type'<>'explanation' and (item->>'unit')::int > 0 then
        insert into public.exercise_grammar_patterns(exercise_id,grammar_pattern_id,is_primary)
        select exercise,id,true from public.grammar_patterns where code='GP'||(case when (item->>'unit')::int=16 then 15 else least((item->>'unit')::int,16) end)::text on conflict do nothing;
      end if;
    end loop;
  end loop;
  select l.id into lesson from public.lessons l join public.modules m on m.id=l.module_id where m.course_id=course and m.week_number=0 and l.sort_order=4;
  insert into public.vocabulary(language_id,cefr_level_id,lesson_id,german_word,english_meaning)
    select g.id,lv.id,lesson,w.de,w.en from public.languages g join public.cefr_levels lv on lv.language_id=g.id
    cross join (values ('Wasser','water: w sounds like English v'),('zehn','ten: z is /ts/'),('schön','beautiful: rounded ö'),
      ('Sie','you (polite): long ie'),('mein','my: ei like English eye'),('die Straße','the street: ß after a long vowel')) w(de,en)
    where g.code='de' and lv.code='A1' and not exists(select 1 from public.vocabulary v where v.lesson_id=lesson and v.german_word=w.de and not v.is_custom);
  update public.exercises set content=jsonb_build_object('vocabulary_ids',(select jsonb_agg(id order by german_word) from public.vocabulary where lesson_id=lesson and not is_custom))
    where lesson_id=lesson and type='flashcard_set' and content is distinct from jsonb_build_object('vocabulary_ids',(select jsonb_agg(id order by german_word) from public.vocabulary where lesson_id=lesson and not is_custom));
  update public.exercise_competencies ec set is_primary=true from public.exercises e,public.lessons l,public.modules m,public.competencies c
    where ec.exercise_id=e.id and e.lesson_id=l.id and l.module_id=m.id and m.course_id=course and m.week_number=0
      and c.id=ec.competency_id and not ec.is_primary and ((e.type='speaking_prompt' and c.mode='spoken_interaction') or (e.type='listening_comprehension' and c.mode='listening'));
  -- Make the foundation diagnostic genuinely auditory and correct the inverted ß item.
  update public.assessment_questions q set rubric='Self-check: 0 = not yet able to spell a name or say a number; 5 = one task is understandable with pauses; 10 = both are understandable. If the basics feel familiar, open Unit 1. Otherwise choose any of the four Unit 0 micro-lessons to practise. This diagnostic does not award mastery.'
    from public.assessments a where q.assessment_id=a.id and a.week_number=0 and q.sort_order=5
      and a.cefr_level_id=(select cefr_level_id from public.courses where id=course)
      and q.rubric like '%three short lessons%';
  update public.exercises e set content=jsonb_set(jsonb_set(e.content,'{worked_example}',
    to_jsonb(E'Empfang: Guten Tag! Wie heißen Sie?\\nGast: Ich heiße Schäfer.\\nEmpfang: Können Sie das bitte buchstabieren?\\nGast: Ja: S. C. H. A-Umlaut. F. E. R.\\nEmpfang: Vielen Dank!'::text)),
    '{notes}','["A-Umlaut, O-Umlaut and U-Umlaut are useful names when spelling clearly.","Practise the letters in your chosen name first. Use the alphabet list as a reference; you do not need to memorise it before speaking."]'::jsonb)
    from public.lessons l,public.modules m where e.lesson_id=l.id and l.module_id=m.id and m.course_id=course and m.week_number=0 and l.sort_order=1
      and e.type='explanation' and e.stage='demonstrate' and e.content::text like '%Ä wie Umlaut%';
  update public.exercises e set content=jsonb_set(e.content,'{instructions}',
    to_jsonb('Say Ich heiße ... with your own or a fictional name, then spell it using German letter names. Keep your name pronounced as you normally say it; spelling helps your listener understand. Use the alphabet reference if you need it.'::text))
    from public.lessons l,public.modules m where e.lesson_id=l.id and l.module_id=m.id and m.course_id=course and m.week_number=0 and l.sort_order=1
      and e.type='speaking_prompt' and e.content->>'instructions' like '%closest to hearing it%';
  update public.exercises e set content=jsonb_set(e.content,'{questions}',
    '[{"q":"What does the speaker ask for?","options":["Slower speech","The bill","A new appointment"],"answerIndex":0}]'::jsonb)
    from public.lessons l,public.modules m where e.lesson_id=l.id and l.module_id=m.id and m.course_id=course and m.week_number=0 and l.sort_order=3
      and e.type='listening_comprehension' and e.content->'questions'->0->>'q'='Was möchte die Person?';
  update public.exercises e set content=replace(replace(replace(e.content::text,
    'sechzehn and siebzehn drop a letter for easier pronunciation','sechs loses its final s in sechzehn; sieben loses en in siebzehn'),
    'each drop a letter before', 'are shortened before'),
    ', which is the opposite of how many English speakers read numbers aloud','')::jsonb
    from public.lessons l,public.modules m where e.lesson_id=l.id and l.module_id=m.id and m.course_id=course and m.week_number=0
      and e.type='explanation' and (e.content::text like '%drop a letter%' or e.content::text like '%opposite of how many English%');
  update public.exercises e set content=jsonb_set(e.content,'{transcript}',to_jsonb('Guten Tag! Ich heiße Keller. K. E. Doppel-L. E. R.'::text))
    from public.lessons l,public.modules m where e.lesson_id=l.id and l.module_id=m.id and m.course_id=course and m.week_number=0 and e.content->>'transcript'='Guten Tag! Ich heiße Keller. K-E-double L-E-R.';
  update public.exercises e set content=jsonb_set(e.content,'{audio_text}',to_jsonb('A. B. C. D. E. F. G. H. I. J. K. L. M. N. O. P. Q. R. S. T. U. V. W. X. Y. Z. Ä. Ö. Ü. Eszett.'::text))
    from public.lessons l,public.modules m where e.lesson_id=l.id and l.module_id=m.id and m.course_id=course and m.week_number=0 and l.sort_order=1 and e.type='explanation' and e.stage='teach' and not (e.content ? 'audio_text');
  update public.exercises e set content=jsonb_set(e.content,'{body}',to_jsonb(replace(replace(e.content->>'body','umlauts -- said with rounded or fronted lips','umlauts -- ö and ü have rounded lips; ä is a front vowel'),'used after a long vowel:','used after a long vowel or diphthong:')))
    from public.lessons l,public.modules m where e.lesson_id=l.id and l.module_id=m.id and m.course_id=course and m.week_number=0 and e.content->>'body' like '%umlauts -- said with rounded or fronted lips%';
  update public.assessment_questions q set prompt='Hör zu. Welche Zahl hörst du?',prompt_en='Listen. Which number do you hear?',
    content='{"audio_text":"siebzehn","options":["7","17","70"]}',correct_answer='{"index":1}'
    from public.assessments a where q.assessment_id=a.id and a.week_number=0 and q.sort_order=2 and a.cefr_level_id=(select cefr_level_id from public.courses where id=course)
      and q.content is distinct from '{"audio_text":"siebzehn","options":["7","17","70"]}'::jsonb;
  update public.assessment_questions q set prompt='Wie klingt ß?',prompt_en='Which sound does ß represent?'
    from public.assessments a where q.assessment_id=a.id and a.week_number=0 and q.sort_order=4 and a.cefr_level_id=(select cefr_level_id from public.courses where id=course);
  update public.modules set title='German basics: start here or check what you know' where course_id=course and week_number=0 and title<>'German basics: start here or check what you know';
  -- Keep larger tasks available as stretch work; the new practical email is the A1 core.
  update public.lessons set is_optional=true where module_id in(select id from public.modules where course_id=course and week_number=14) and sort_order in(1,2) and not is_optional;
  update public.lessons set description=description||' Optional stretch task: for the A1 core, use the short practical email lesson in this unit.'
    where module_id in(select id from public.modules where course_id=course and week_number=14) and sort_order in(1,2) and description not like '%Optional stretch task:%';
end;
$pedagogy$;
revoke all on function public.apply_a1_pedagogy_updates() from public,anon,authenticated,service_role;
`;
writeFileSync('supabase/migrations/00047_a1_pedagogy_expansion.sql',source);
console.log('Authored',rows.length,'additional micro-lessons');
