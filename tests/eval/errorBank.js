/**
 * Банк ошибок (уровень 1 дорожной карты, 28.11): каждая грубая ошибка, которую судья нашёл в прошлых прогонах
 * (verdict.critical), — касание целиком с его планом через ТЕКУЩИЕ проверки кода (autoCompose.codeChecks, как
 * остаток в run.js). Бесплатно, без модели: видно, какие настоящие ошибки DeepSeek код сейчас ловит, какие нет,
 * и не сломала ли правка уже пойманное.
 *   node tests/eval/errorBank.js <папка с прогонами (runs/*\/report.json)> [--misses]
 * Отчёты — ветка eval-reports (git worktree / архив). «Поймано по теме» — замечание кода про ту же ошибку.
 */
process.env.CRITIC = 'off';
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const { SITUATIONS, EVAL_TODAY } = require('./situations');
const DIR = process.argv[2];
const SHOW = process.argv.includes('--misses');
if (!DIR) { console.error('Укажите папку с прогонами'); process.exit(2); }
// Без базы и журнала (как run.js): модули проекта не должны ходить в Supabase.
const fake = (f, exports) => { require.cache[f] = { id: f, filename: f, loaded: true, exports, children: [], paths: [] }; };
fake(path.join(ROOT, 'db.js'), {});
fake(path.join(ROOT, 'engine', 'agentLog.js'), { runWithDeal: (_id, fn) => fn(), listAgentCalls: async () => [], recordAgentCall: () => {} });
fake(path.join(ROOT, 'agentRunner.js'), { callAgent: async () => { throw new Error('банк ошибок — без модели'); } });
const { codeChecks } = require(path.join(ROOT, 'engine', 'autoCompose.js'));
const { timelineForDeal } = require(path.join(ROOT, 'engine', 'timeline.js'));

// Номер ошибки судьи (rubric.md) → замечание кода по той же теме.
const TOPIC = {
  1: /цену клиента|уступка — небольшая|торг/i, 2: /к открытию|не успева|дат[аы] готовност|срок/i, 3: /упр[её]к/i,
  4: /выдумк|не найден|не из данных|кейс|не подтвержд/i, 5: /через вашу голову|в обход|согласи[ея] контакт|лпр/i,
  6: /голосом|деньг/i, 7: /специалист|сам не едет|приед|выезд/i, 8: /женщина|мужчина|род[еу]/i, 9: /902|москв/i,
  10: /калька|неживая|живая речь|ии-|штамп/i
};
const SIGN = { industry: 'signage', install_days_min: 2, install_days_max: 3 };
const errNo = (e) => Number(String(e || '').match(/^\s*(\d{1,2})/)?.[1]) || (/деньги письменно/i.test(e) ? 6 : /упр[её]к/i.test(e) ? 3 : /выдуман/i.test(e) ? 4 : /род/i.test(e) ? 8 : /обещани/i.test(e) ? 2 : /калька|неживая/i.test(e) ? 10 : 0);

function setOf(sit, res, set) {
  const steps = sit.steps || [];
  const m = String(set).match(/intermediate_stages\[(\d+)\]/);
  if (m) {
    const i = Number(m[1]); const st = res.stages?.[i];
    return st && { plan: st.plan, touches: st.touches, today: steps[i]?.today || sit.today || EVAL_TODAY, src: [sit.first, ...steps.slice(0, i + 1).map((s) => s.text)] };
  }
  const two = !!(sit.reply || steps.length);
  if (set === 'before_reply' && two) return res.first_round && { plan: res.first_round.plan, touches: res.first_round.touches, today: sit.today || EVAL_TODAY, src: [sit.first] };
  return { plan: res.plan, touches: res.touches, today: (steps.length ? steps[steps.length - 1].today : null) || sit.today || EVAL_TODAY, src: [sit.first, ...(sit.reply ? [sit.reply] : steps.map((s) => s.text))] };
}

const rows = [];
const runs = fs.readdirSync(DIR).filter((d) => fs.existsSync(path.join(DIR, d, 'report.json'))).sort();
for (const run of runs) {
  const rep = JSON.parse(fs.readFileSync(path.join(DIR, run, 'report.json'), 'utf8'));
  for (const res of rep.results || []) {
    const sit = SITUATIONS.find((s) => s.id === res.id);
    if (!sit) continue;
    for (const c of res.verdict?.critical || []) {
      const s = setOf(sit, res, c.set);
      const touch = s?.touches?.find((t) => Number(t.touchpoint_number) === Number(c.n));
      if (!touch) continue;
      process.env.KLOUZER_TODAY = s.today;
      const deal = { ...SIGN, ...sit.deal, current_state: 'COMPOSING' };
      const source = `${s.src.join('\n\n')}\n${deal.client}\n${deal.product}`;
      let fixes = [];
      try {
        const r = codeChecks({ messages: s.touches }, timelineForDeal(deal), s.plan || [], source);
        const mr = (r.messages_reviewed || []).find((x) => Number(x.touchpoint_number) === Number(c.n));
        if (mr && mr.verdict !== 'ОДОБРЕНО') fixes = [String(mr.fix_instructions || '')];
      } catch (e) { fixes = [`(ошибка проверки: ${e.message})`]; }
      const no = errNo(c.error);
      rows.push({ run, id: res.id, set: c.set, n: c.n, no, error: c.error, quote: c.quote, flagged: fixes.length > 0, onTopic: fixes.length > 0 && !!TOPIC[no]?.test(fixes.join(' ')), fix: fixes.join(' ') });
    }
  }
}

const by = {};
for (const r of rows) { const k = r.no || 0; (by[k] = by[k] || { all: 0, flagged: 0, onTopic: 0 }); by[k].all++; if (r.flagged) by[k].flagged++; if (r.onTopic) by[k].onTopic++; }
const NAMES = { 1: 'цена клиента как согласованная', 2: 'обещание к дате при «не успеваем»', 3: 'упрёк клиенту', 4: 'выдуманный факт / кейс / вилка', 5: 'обход контакта к ЛПР', 6: 'деньги письменно', 7: 'менеджер сам едет', 8: 'род глаголов менеджера', 9: '902-ПП', 10: 'неживая речь / калька', 0: 'прочее' };
const tot = rows.length; const fl = rows.filter((r) => r.flagged).length; const ot = rows.filter((r) => r.onTopic).length;
console.log(`Банк ошибок: ${runs.length} прогонов, грубых ошибок с найденным касанием — ${tot}.`);
console.log(`Код сейчас ставит касание на правку: ${fl} (${Math.round(100 * fl / Math.max(tot, 1))}%), из них замечание по той же теме: ${ot} (${Math.round(100 * ot / Math.max(tot, 1))}%).\n`);
console.log('| Ошибка | Всего | На правку | По теме |\n|---|---|---|---|');
for (const k of Object.keys(by).sort((a, b) => by[b].all - by[a].all)) console.log(`| ${k}. ${NAMES[k] || '?'} | ${by[k].all} | ${by[k].flagged} | ${by[k].onTopic} |`);
if (SHOW) {
  console.log('\nНе пойманы по теме:');
  for (const r of rows.filter((x) => !x.onTopic)) console.log(`- [${r.run.slice(0, 16)} · сит. ${r.id} · ${r.set} #${r.n}] ${r.no}. «${String(r.quote).slice(0, 140)}»${r.flagged ? `\n    код: ${r.fix.slice(0, 160)}` : ''}`);
}
fs.writeFileSync(process.env.BANK_OUT || '/tmp/error-bank.json', JSON.stringify(rows, null, 1));
