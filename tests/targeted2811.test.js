/**
 * Прицельный прогон 1 (28.11, 8 трудных ситуаций, 90a2095): «нет», которые прошли мимо кода, — дословно из отчёта.
 */
const assert = require('assert');
const { findPlanIssues } = require('../engine/planChecks');
const { findBannedPhrases } = require('../engine/phraseCheck');
const { SITUATIONS } = require('./eval/situations');
let n = 0;
function check(name, fn) { fn(); n++; console.log(`  ✓ ${name}`); }
const s18 = SITUATIONS.find((x) => x.id === 18);
const SRC18 = [s18.first, ...s18.steps.map((x) => x.text)].join('\n\n');
const fixesOf = (msgs, plan, src) => findPlanIssues(msgs, plan || msgs.map((m) => ({ touchpoint_number: m.touchpoint_number })), src).flatMap((r) => r.fixes);
const banned = (body, src = '') => findBannedPhrases([{ touchpoint_number: 1, channel: 'Звонок', body }], src).flatMap((x) => x.fixes || [x.fix]);

check('«понял ваш ориентир — 550. Полномочий нет, но я пойду к руководителю» — выбить всю цену клиента, на правку', () => {
  const t = 'Игорь Петрович, я понял ваш ориентир — 550. У меня таких полномочий нет, но я пойду к руководителю. Скинете КП конкурента — я сразу сверю составы.';
  assert.ok(fixesOf([{ touchpoint_number: 1, channel: 'Звонок', body: t }], null, SRC18).some((f) => /Уступка — небольшая/.test(f)));
  // Приём владельца без цифры клиента и с небольшой уступкой — можно (шаг 7, 21.11).
  const ok = 'Игорь Петрович, 550 — точно не смогу. У меня таких полномочий нет, попробую согласовать с руководителем 5% при оплате наличными — если получится, подписываем?';
  assert.ok(!fixesOf([{ touchpoint_number: 1, channel: 'Звонок', body: ok }], null, SRC18).some((f) => /Уступка — небольшая/.test(f)));
  const ok2 = 'По цене вы просили 550 — всё верно? У меня таких полномочий нет, попробую согласовать с руководителем — если получится, заключаемся?';
  assert.ok(!fixesOf([{ touchpoint_number: 1, channel: 'Звонок', body: ok2 }], null, SRC18).some((f) => /Уступка — небольшая/.test(f)));
});

check('«я сам приеду к вам на объект» — менеджер едет сам, на правку', () => {
  assert.ok(banned('Или, если удобнее, я сам приеду к вам на объект — проект у нас крупный.').length);
  assert.ok(banned('Могу сама подъехать к вам и всё показать.').length);
  assert.ok(!banned('Приезжайте к нам в цех в Щёлково — заведующий всё покажет, я буду на связи по Zoom.').length);
});

check('«помните, мы проговаривали, что вы пришлёте КП конкурента» — клиент не обещал, выдумка', () => {
  assert.ok(banned('Чтобы разговор был предметным, помните, мы проговаривали, что вы пришлёте КП конкурента за 480? Скинете сейчас — сверю составы.', SRC18).length);
  // Клиент правда обещал — шаблон владельца, можно.
  assert.ok(!banned('Помните, мы проговаривали, что пришлёте фото фасада? Скинете сейчас — сразу сделаю визуализацию.', 'Наталья (08.11): пришлю реквизиты и фото фасада в понедельник.').length);
});

check('цель плана — встреча на производстве, а текст зовёт только в Zoom — на правку; деньги-замечание не подменяет цель', () => {
  const plan = [{ touchpoint_number: 4, channel: 'WhatsApp', goal: 'Пригласить на встречу на производстве — через выгоду ЛПР' }];
  const t = 'Тимур, привет! Вчера смонтировали вывеску для барбершопа — очень похожий на твой формат. Если хочешь, давай покажу решение за 15 минут в Zoom или созвонимся. Сегодня в 16:00 удобно?';
  assert.ok(fixesOf([{ touchpoint_number: 4, channel: 'WhatsApp', body: t }], plan, 'Люберцы. Тимур: дорого.').some((f) => /встреча на производстве/i.test(f)));
  const ok = 'Тимур, привет! Приезжай к нам в цех в Мытищах — заведующий покажет, как делаем буквы, я подключусь по Zoom. В четверг после 17:00 удобно?';
  assert.ok(!fixesOf([{ touchpoint_number: 4, channel: 'WhatsApp', body: ok }], plan, 'Люберцы. Тимур: дорого.').some((f) => /встреча на производстве/i.test(f)));
  const money = fixesOf([{ touchpoint_number: 4, channel: 'WhatsApp', body: 'Тимур, привет! Приезжай к нам в цех в Мытищах — заведующий всё покажет. А по бюджету подберём вариант.' }], plan, 'Люберцы. Тимур: дорого.').join(' ');
  assert.ok(/цель касания по плану/i.test(money), money);
});

console.log(`targeted2811: ${n} проверок пройдено`);
