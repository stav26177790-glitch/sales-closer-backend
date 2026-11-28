// Итоговые касания первого офлайн-прогона (дошли до менеджера без замечаний) — через исправленные проверки.
const path = require('path'); const ROOT = path.resolve(process.argv[2]);
const R = require('./control3011_responses'); const sit = require('./control3011_deal');
const { findPlanIssues } = require(path.join(ROOT, 'engine/planChecks'));
const { findBannedPhrases } = require(path.join(ROOT, 'engine/phraseCheck'));
const src1 = `${sit.first}\n${sit.deal.client}\n${sit.deal.product}`;
const src2 = `${sit.first}\n\n${sit.steps[0].text}\n${sit.deal.client}\n${sit.deal.product}`;
const t1 = [R.writer[1].composer_output.messages[0], ...R.editor[0].editor_output.messages.slice(1)];
const t2 = [R.writer[R.writer.length - 1].composer_output.messages[0]];
const show = (label, msgs0, src, plan) => { console.log('==', label); const msgs = msgs0.map((m) => ({ ...m, channel: /call|звон/i.test(m.channel) ? 'Звонок' : m.channel }));
  const pi = findPlanIssues(msgs, plan, src); const bp = findBannedPhrases(msgs, src);
  for (const m of msgs) { const f = [...(pi.find((x) => x.touchpoint_number === m.touchpoint_number)?.fixes || []), ...bp.filter((x) => x.touchpoint_number === m.touchpoint_number).flatMap((x) => x.fixes || [x.fix || x.phrase || JSON.stringify(x)])];
    console.log(` #${m.touchpoint_number}: ${f.length ? f.map((x) => '⛔ ' + String(x).slice(0, 110)).join('\n      ') : 'чисто'}`); } };
show('ход 1 (итог, который раньше прошёл)', t1, src1, t1.map((m) => ({ touchpoint_number: m.touchpoint_number })));
show('ход 2 (итог, который раньше прошёл)', t2, src2, [{ touchpoint_number: 1, path_mode: 'step', channel: 'Звонок', scenarios: ['torg', 'want_see'] }]);
