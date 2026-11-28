// Запуск из корня бэкенда: node tests/offline/drive.js . tests/offline/control3011_deal.js tests/offline/control3011_responses.js  (вывод — /tmp/klouzer-offline)
// Офлайн-прогон одной сделки через настоящий код Клоузера (engine/autoFlow.runPath),
// как tests/eval/run.js, но вместо модели — ответы агентов из responses.js (сыграны по agents/*.md).
// Нет готового ответа → вход агента пишется в pending/<n>_<agent>.json, прогон останавливается.
//   node drive.js <repo> <deal.js> <responses.js>
const fs = require('fs');
const path = require('path');
const [ROOT, DEAL_FILE, RESP_FILE] = process.argv.slice(2).map((p) => path.resolve(p));
const sit = require(DEAL_FILE);
const responses = require(RESP_FILE);
process.env.LLM_PROVIDER = 'deepseek';
process.env.KLOUZER_TODAY = sit.today;
process.env.CRITIC = process.env.CRITIC || 'on';
const OUT = process.env.OFFLINE_OUT || '/tmp/klouzer-offline';
fs.mkdirSync(path.join(OUT, 'pending'), { recursive: true });

const queues = {}; for (const [a, q] of Object.entries(responses)) queues[a] = q.slice();
const calls = [];
class Pending extends Error {}

let deal = { id: 'offline-1', current_state: 'INIT', criteria: { financial: '', need: '', trust: '', authority: '', urgency: '' }, ...sit.deal };
let memory = null; const messages = [];
const dbApi = {
  async getDeal() { return deal; }, async loadMemory() { return memory; }, async getMessages() { return messages.slice(); },
  async updateDealState(_id, patch) { deal = { ...deal, ...patch }; return deal; },
  async saveMemory(_id, m) { memory = m; }, async addMessage(_id, role, content, state) { messages.push({ role, content, state }); }
};
const fake = (f, exports) => { require.cache[f] = { id: f, filename: f, loaded: true, exports, children: [], paths: [] }; };
fake(path.join(ROOT, 'db.js'), dbApi);
fake(path.join(ROOT, 'engine', 'agentLog.js'), { runWithDeal: (_id, fn) => fn(), listAgentCalls: async () => [], recordAgentCall: () => {} });
fake(path.join(ROOT, 'agentRunner.js'), {
  async callAgent(agent, input) {
    const n = calls.length + 1;
    calls.push({ n, agent });
    const q = queues[agent];
    if (!q || !q.length) {
      fs.writeFileSync(path.join(OUT, 'pending', `${String(n).padStart(2, '0')}_${agent}.json`), JSON.stringify(input, null, 1));
      throw new Pending(`нужен ответ агента ${agent} (вызов №${n})`);
    }
    const next = q.shift();
    return typeof next === 'function' ? next(input) : JSON.parse(JSON.stringify(next));
  }
});
const { runPath } = require(path.join(ROOT, 'engine', 'autoFlow.js'));
const { codeChecks } = require(path.join(ROOT, 'engine', 'autoCompose.js'));
const { timelineForDeal } = require(path.join(ROOT, 'engine', 'timeline.js'));

(async () => {
  const parts = []; const snaps = [];
  const say = async (message, label, today) => {
    if (today) process.env.KLOUZER_TODAY = today;
    await dbApi.addMessage(deal.id, 'user', message, deal.current_state);
    await runPath(deal.id, message, async (r) => { parts.push({ label, text: r.chatText, state: r.nextState }); await dbApi.addMessage(deal.id, 'agent', r.chatText, r.nextState); });
    snaps.push({ label, today: process.env.KLOUZER_TODAY, state: deal.current_state, plan: deal.last_strategy_output?.touch_plan || [], touches: deal.last_composer_output?.messages || [], check: deal.last_composer_output?._check || null, scores: deal.last_diagnostic_output?.scores, path_mode: deal.last_strategy_output?.path_mode });
  };
  try {
    await say(sit.first, 'первый ход');
    for (const st of sit.steps || []) await say(st.text, st.label, st.today);
  } catch (e) {
    fs.writeFileSync(path.join(OUT, 'chat.md'), parts.map((p) => `## ${p.label} [${p.state}]\n\n${p.text}`).join('\n\n'));
    if (e instanceof Pending) { console.log('ОСТАНОВ:', e.message); console.log('вызовы:', calls.map((c) => `${c.n}:${c.agent}`).join(' ')); return; }
    throw e;
  }
  const left = Object.entries(queues).filter(([, q]) => q.length).map(([a, q]) => `${a}:${q.length}`);
  const source = messages.filter((m) => m.role === 'user').map((m) => m.content).join('\n\n');
  const res = snaps.map((s) => {
    let residual = [];
    try { const r = codeChecks({ messages: s.touches }, timelineForDeal(deal), s.plan, `${source}\n${deal.client}\n${deal.product}`); residual = (r.messages_reviewed || []).filter((x) => x.verdict !== 'ОДОБРЕНО').map((x) => ({ n: x.touchpoint_number, fix: x.fix_instructions })); } catch (e) { residual = [`codeChecks: ${e.message}`]; }
    return { ...s, residual };
  });
  fs.writeFileSync(path.join(OUT, 'chat.md'), parts.map((p) => `## ${p.label} [${p.state}]\n\n${p.text}`).join('\n\n'));
  fs.writeFileSync(path.join(OUT, 'result.json'), JSON.stringify({ calls, left, res }, null, 1));
  console.log('ГОТОВО. вызовы:', calls.map((c) => `${c.n}:${c.agent}`).join(' '), '| неиспользованные ответы:', left.join(', ') || 'нет');
})();
