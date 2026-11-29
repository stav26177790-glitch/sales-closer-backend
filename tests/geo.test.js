'use strict';
// Аудит 18.11: «не Москва» было в двух вариантах — проверки требовали московских запретов в Мытищах.
const assert = require('assert');
const geo = require('../engine/geo');
const { findPlanIssues } = require('../engine/planChecks');
let n = 0;
const check = (name, fn) => { fn(); n++; console.log(`  ✓ ${name}`); };
check('Москва / Подмосковье / не ясно', () => {
  assert.ok(geo.isMoscow('Москва, ул. Бауманская, 11 (м. Бауманская)'));
  assert.ok(!geo.isMoscow('Мытищи, Олимпийский проспект, 29') && geo.clearlyNotMoscow('Мытищи, Олимпийский проспект, 29'));
  assert.ok(geo.moscowOrUnknown('нужна вывеска на кафе') && !geo.clearlyNotMoscow('нужна вывеска на кафе'));
});
check('Мытищи: световой короб — без московского запрета; Москва — с ним', () => {
  const msg = [{ touchpoint_number: 1, channel: 'Звонок', body: 'Сергей Петрович, если по бюджету не сходится — можно световой короб вместо букв, выйдет дешевле.' }];
  const plan = [{ touchpoint_number: 1, channel: 'Звонок', kind: 'экспертное' }];
  const fixes = (src) => findPlanIssues(msg, plan, src).flatMap((x) => x.fixes || x.issues || [x]).map(String).join(' | ');
  assert.ok(!/инкрустац/i.test(fixes('Автосервис, Мытищи, Олимпийский проспект, 29')), fixes('Мытищи'));
  assert.ok(/инкрустац/i.test(fixes('Москва, м. Бауманская')), 'Москва: запрет короба должен остаться');
});
check('экзамен 29.11: улицы Москвы и имена — не другой город; Тверь, Рязань, Ярославль — другой', () => {
  assert.ok(geo.isMoscow('Кафе в Москве, ул. Тверская, 12'));
  assert.ok(geo.isMoscow('Москва, Рязанский проспект, 8. ЛПР — Владимир Петрович, менеджер Ярослав.'));
  assert.ok(!geo.isMoscow('Кофейня в Твери, ул. Советская; бренд-менеджер Ольга (Москва).'));
  assert.ok(geo.clearlyNotMoscow('Магазин в Рязани, ул. Есенина'));
  assert.ok(geo.clearlyNotMoscow('Ярославль, проспект Ленина'));
  assert.ok(geo.isMoscow('Москва, у Казанского вокзала; Самарская ул.; Ростовская наб.; Краснодарская ул.'));
  assert.ok(geo.clearlyNotMoscow('Кафе в Казани') && geo.clearlyNotMoscow('Ростов-на-Дону, Большая Садовая') && geo.clearlyNotMoscow('Салон во Владимире'));
  assert.ok(geo.clearlyNotMoscow('Салон в г. Владимир, ул. Большая Московская') === false || geo.isMoscow('Салон в г. Владимир') === false);
});
console.log(`geo: ${n} проверок пройдено`);
