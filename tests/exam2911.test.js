/**
 * Экзамен 29.11 (25 ситуаций, 3767e99: 67% «как есть», 3,5% «нет»): решения владельца «делай» — дословно из отчёта.
 */
const path = require('path');
const assert = require('assert');
const ROOT = path.join(__dirname, '..');
const fake = (f, e) => { require.cache[f] = { id: f, filename: f, loaded: true, exports: e, children: [], paths: [] }; };
fake(path.join(ROOT, 'db.js'), {});
fake(path.join(ROOT, 'engine', 'agentLog.js'), { runWithDeal: (_id, fn) => fn(), listAgentCalls: async () => [], recordAgentCall: () => {} });
const { grossFirst, isGross } = require('../engine/fixPriority');
const { repeatedPhrases, findPlanIssues } = require('../engine/planChecks');
const { tidyTouches } = require('../engine/autoCompose');
const { SITUATIONS } = require('./eval/situations');
let n = 0;
function check(name, fn) { fn(); n++; console.log(`  ✓ ${name}`); }

check('1. Со второго возврата касания — только грубые замечания; стиль не съедает круги', () => {
  const STYLE = 'Касание дословно повторяет образец № 4 — образец только ориентир смысла и тона.';
  const GROSS = 'Неживая речь / ИИ-калька (владелец 18.11 — жёстко). Сказать так, как менеджер сказал бы вслух.';
  const code = () => ({ messages_reviewed: [{ touchpoint_number: 1, verdict: 'НА ДОРАБОТКУ', fix_list: [STYLE, GROSS], fix_instructions: `${STYLE} ${GROSS}` }] });
  const first = grossFirst(code(), { 1: 1 });
  assert.ok(first.messages_reviewed[0].fix_instructions.includes(STYLE), 'первый возврат — все замечания');
  const second = grossFirst(code(), { 1: 2 });
  assert.ok(!second.messages_reviewed[0].fix_instructions.includes(STYLE) && second.messages_reviewed[0].fix_instructions.includes('калька'));
  const styleOnly = grossFirst({ messages_reviewed: [{ touchpoint_number: 1, verdict: 'НА ДОРАБОТКУ', fix_list: [STYLE], fix_instructions: STYLE }] }, { 1: 3 });
  assert.equal(styleOnly.messages_reviewed[0].fix_instructions, STYLE, 'нет грубых — стиль остаётся');
  for (const g of ['Всё, что касается денег — голосом', 'Убрать упрёк «вы говорили»', 'Менеджер — женщина (по её словам в материалах)', '902-ПП — правила Москвы', 'Цену клиента ниже КП не принимать']) assert.ok(isGross(g), g);
  assert.ok(!isGross('Сократить: 1938 из 1500 символов'));
});

check('2. Повтор довода: три причины из образца слово в слово на следующем этапе; кейс «Kaufman» дважды — на правку', () => {
  const reasons = 'Коротко и по делу, хорошо? Вы получаете проект под ваш бокс. Ведёт проект один человек — я — от макета до монтажа: вам не нужно бегать между дизайнером, цехом и монтажниками.';
  const r = repeatedPhrases([{ touchpoint_number: 1, recipient: 'Сергей', body: `Сергей Петрович, добрый день! ${reasons}` }], [{ touchpoint_number: 1, recipient: 'Сергей' }], [{ body: `Сергей Петрович, добрый день! Это Анна. ${reasons}` }]);
  assert.equal(r.length, 1, JSON.stringify(r));
  const k = repeatedPhrases([
    { touchpoint_number: 2, recipient: 'Алина', body: 'Алина, добрый день! Делали световые буквы для отеля Kaufman — тоже премиальный объект.' },
    { touchpoint_number: 4, recipient: 'Алина', body: 'Алина, напомню: для отеля Kaufman мы делали буквы — так же сделаем и вам.' }
  ]);
  assert.ok(k.some((x) => x.isCase && x.touchpoint_number === 4), JSON.stringify(k));
  const fx = findPlanIssues([
    { touchpoint_number: 2, channel: 'Email', recipient: 'Алина', body: 'Алина, добрый день! Делали световые буквы для отеля Kaufman — тоже премиальный объект.' },
    { touchpoint_number: 4, channel: 'WhatsApp', recipient: 'Алина', body: 'Алина, напомню: для отеля Kaufman мы делали буквы.' }
  ], [{ touchpoint_number: 2, recipient: 'Алина' }, { touchpoint_number: 4, recipient: 'Алина' }], 'Бутик-отель «Арка», Москва.').flatMap((x) => x.fixes).join(' ');
  assert.ok(/Повтор довода: кейс «kaufman»/i.test(fx), fx);
  // Приветствие и представление в каждом звонке — не повтор; письмо для пересылки ЛПР может повторить кейс.
  const intro = 'Ольга, добрый день! Это Анна из «Яркой Рекламы», удобно минуту? [пауза]';
  assert.equal(repeatedPhrases([{ touchpoint_number: 1, recipient: 'Ольга', body: `${intro} Есть вопрос по макету.` }, { touchpoint_number: 2, recipient: 'Ольга', body: `${intro} Подготовили визуализацию.` }]).length, 0);
  assert.equal(repeatedPhrases([
    { touchpoint_number: 1, recipient: 'Ирина', body: 'Ирина, делали вывеску для отеля Kaufman.' },
    { touchpoint_number: 2, recipient: 'Ирина', body: 'Текст, чтобы переслать руководителю: делали вывеску для отеля Kaufman.' }
  ]).filter((x) => x.isCase).length, 0);
});

check('3. «Это [Имя] из «Яркой Рекламы»» без имени и «902-ПП для Твери» в подготовке — правит код', () => {
  const s20 = SITUATIONS.find((x) => x.id === 20);
  const out = { messages: [{ touchpoint_number: 1, body: 'Ольга, добрый день! Это [Имя] из «Яркой Рекламы», мы с вами про вывеску.', hook: { prep: 'Перед касанием: открыть брендбук «Зерно», КП и макет; проверить по 902-ПП требования к вывеске в Твери (если применимо — уточнить местные правила); подготовить фото работ.' } }] };
  tidyTouches(out, s20.first);
  assert.equal(out.messages[0].body, 'Ольга, добрый день! Это менеджер «Яркой Рекламы», мы с вами про вывеску.');
  assert.ok(!/902/.test(out.messages[0].hook.prep) && /подготовить фото работ/.test(out.messages[0].hook.prep), out.messages[0].hook.prep);
  const named = { messages: [{ touchpoint_number: 1, body: 'Ольга, добрый день! Это [Имя] из «Яркой Рекламы».' }] };
  tidyTouches(named, 'Я — Дмитрий, менеджер. Кафе в Твери.');
  assert.ok(/Это Дмитрий из/.test(named.messages[0].body), named.messages[0].body);
  const msk = { messages: [{ touchpoint_number: 1, body: 'Ок', hook: { prep: 'Перед касанием: проверить макет по 902-ПП.' } }] };
  tidyTouches(msk, 'Кафе в Москве, ул. Тверская, 12');
  assert.ok(/902/.test(msk.messages[0].hook.prep), 'Москва (даже на Тверской) — 902-ПП остаётся');
});

// ── Прицельный прогон 29.11 (ed9f0c6) ──
const { findBannedPhrases } = require('../engine/phraseCheck');
const { checkScenario } = require('../engine/scenarios');
const srcOf = (id, upto = 99) => { const s = SITUATIONS.find((x) => x.id === id); return [s.first, ...(s.steps || []).slice(0, upto).map((x) => x.text)].join('\n\n'); };
const banned = (body, src) => findBannedPhrases([{ touchpoint_number: 1, channel: 'Звонок', body }], src).flatMap((x) => x.fixes || [x.fix]);
check('4. «Ты говорил «подумаю до конца недели» — неделя прошла» — упрёк; «Ты говорил, что был негативный опыт» — клиент не говорил', () => {
  assert.ok(banned('Тимур, привет! Ты говорил «подумаю до конца недели» — неделя прошла, решил набрать.', srcOf(13)).length);
  assert.ok(banned('Тимур, привет! Ты говорил, что был негативный опыт с прошлым подрядчиком — хочу, чтобы ты не рисковал.', srcOf(22)).some((f) => /не говорил/.test(f)));
  // Настоящие слова клиента — можно.
  assert.ok(!banned('Тимур, привет! Ты писал, что вывеску видно с дороги плохо — давай покажу, как решим.', 'Тимур (12.11): вывеску с дороги видно плохо, хочу ярче. '.repeat(8)).some((f) => /не говорил/.test(f)));
});
check('5. Дата готовности «будет у вас 11–14 декабря» при расчёте 8–9 декабря — на правку; расчётная дата — можно', () => {
  const plan = [{ touchpoint_number: 3, channel: 'Звонок', facts: { permanent_ready_if_start_that_day: '8 декабря (вт) – 9 декабря (ср)' } }];
  const bad = findPlanIssues([{ touchpoint_number: 3, channel: 'Звонок', body: 'Тогда фиксирую слот, и вывеска будет у вас 11–14 декабря. По рукам?' }], plan, srcOf(21, 1)).flatMap((x) => x.fixes);
  assert.ok(bad.some((f) => /не из расчёта/.test(f)), bad.join(' | '));
  const ok = findPlanIssues([{ touchpoint_number: 3, channel: 'Звонок', body: 'Тогда фиксирую слот, и вывеска будет готова 8–9 декабря. По рукам?' }], plan, srcOf(21, 1)).flatMap((x) => x.fixes);
  assert.ok(!ok.some((f) => /не из расчёта/.test(f)), ok.join(' | '));
});
check('6. «Дорого» в письменном касании: приглашение «15 минут в Zoom или по телефону» — принято, разбор цены там не требуется', () => {
  assert.equal(checkScenario('Денис, добрый день! По цене удобнее голосом — это 15 минут в Zoom или по телефону. Сегодня в 16:00 или завтра в 11:00?', ['dorogo'], { channel: 'Мессенджер', voiceOk: true }).length, 0);
});

console.log(`exam2911: ${n} проверок пройдено`);
