// SCOAトレーナーの難易度設定・再開・解説の記号を実ブラウザで検査する（要 Playwright）
// 使い方: NODE_PATH=$(npm root -g) node _build/scoa-test.mjs
import { createRequire } from 'node:module';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
const url = 'file://' + path.resolve('scoa-trainer.html'), KEY = 'scoa-trainer-v1';
const br = await chromium.launch(); let bad = 0; const ng = (m) => { bad++; console.log('NG', m); };
const open = async (state, vp = { width: 375, height: 667 }) => {
  const c = await br.newContext({ viewport: vp }); if (state) await c.addInitScript(([k, v]) => { if (!localStorage.getItem(k)) localStorage.setItem(k, v); }, [KEY, JSON.stringify(state)]);
  const p = await c.newPage(); p.on('pageerror', (e) => ng('pageerror ' + e.message)); await p.goto(url); return p;
};
const st = (p) => p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
const src = await (await import('node:fs')).promises.readFile('scoa-trainer.html', 'utf8');
const Q = new Map(new Function(src.match(/const ALL_Q = \[[\s\S]*?\n\];/)[0] + ';return ALL_Q')().map((q) => [q.id, q]));
if (Q.size !== 540) ng('問題数 ' + Q.size);
const old = (extra) => ({ v: 1, stats: {}, history: [], days: {}, resume: null, settings: { limitSec: 30, timerOn: true, shuffleOpts: true, instantExp: true, theme: 'dark', fontSize: 'm' }, hideAddToHome: true, ...extra });

// 1. 難易度ごとに、出る問題の lv と本番の配分が正しい（以前からの利用者も「難問」が既定になる）
for (const [lv, min] of [[null, 3], ['mid', 2], ['all', 1]]) {
  for (const [btn, n] of [['#btnQuick10', 10], ['#btnMini20', 20], ['#btnFull120', 120]]) {
    const p = await open(old()); if (lv) await p.click(`#homeLevel [data-val="${lv}"]`); await p.click(btn);
    const ids = (await st(p)).resume.ids, qs = ids.map((i) => Q.get(i));
    if (ids.length !== n || new Set(ids).size !== n) ng(`${lv} ${btn} ${ids.length}問`);
    if (qs.some((q) => q.lv < min)) ng(`${lv} ${btn} 低い難易度が混入`);
    if (n === 120) { const c = {}; qs.forEach((q) => (c[q.cat] = (c[q.cat] || 0) + 1)); if (JSON.stringify([c.言語, c.数理, c.論理, c.英語, c.常識]) !== '[20,25,25,30,20]') ng('配分 ' + JSON.stringify(c)); }
    await p.context().close();
  }
}
// 2. 分野別：どの小分野を選んでも空にならない
{
  const p = await open(old());
  const cats = await (await p.click('#btnFields'), p.locator('#fieldsList .field-row').count());
  for (let c = 0; c < cats; c++) {
    await p.locator('#fieldsList .field-row').nth(c).click();
    const t = await p.locator('#fieldsList .field-meta').allTextContents(); const names = await p.locator('#fieldsList .field-name').allTextContents(), cat = await p.textContent('#fieldsTitle');
    names.forEach((s, i) => { const all = [...Q.values()].filter((q) => q.cat === cat && q.sub === s), hi = all.filter((q) => q.lv >= 3).length, want = Math.max(hi, Math.min(10, all.length)); if (parseInt(t[i]) !== want) ng(`${cat} ${s} ${t[i]}（期待 ${want}問）`); });
    await p.click('#fieldsBack');
  }
}
{
  const p = await open(old()); await p.click('#btnFields'); await p.click('#fieldsList .field-row:has-text("英語")'); await p.click('#fieldsList .field-row:has-text("会話表現")');
  const ids = (await st(p)).resume.ids; if (ids.length < Math.min(10, [...Q.values()].filter((q) => q.sub === '会話表現').length) || new Set(ids).size !== ids.length) ng('会話表現 ' + ids.length + '問');
}
// 3. 更新前の「前回の続き」（基礎の問題を含む）が、そのまま再開できる。難易度の選択は残る
{
  const ids = [...Q.values()].filter((q) => q.lv === 1).slice(0, 5).map((q) => q.id);
  const p = await open(old({ resume: { mode: 'field', label: '前の続き', ids, idx: 2, log: [], startedAt: Date.now(), overallEndAt: null } }));
  if (!/2\/5/.test(await p.textContent('#btnResume'))) ng('再開の表示'); await p.click('#btnResume');
  if ((await p.textContent('#opts')).indexOf(Q.get(ids[2]).o[0].replace(/[【】]/g, '')) < 0) ng('再開した問題が違う');
}
{ const p = await open(old()); await p.click('#homeLevel [data-val="mid"]'); const saved = await st(p), p2 = await open(saved); // 負荷がかかると再読み込みに書き込みが間に合わないので、保存された内容を新しい画面で開いて確かめる
  if (saved.settings.level !== 'mid' || (await p2.textContent('#homeLevel .active')) !== '標準以上') ng('難易度が保存されない'); }
// 4. 不正解のとき、上に出る正解の記号が、画面で「正解」の付いた選択肢と一致する
{
  const p = await open(old()); await p.click('#btnMini20');
  for (let i = 0; i < 20; i++) {
    const s = await st(p), q = Q.get(s.resume.ids[s.resume.idx]), plain = (t) => t.replace(/[【】]/g, '');
    const tx = await p.locator('#opts .opt-tx').allTextContents(), right = tx.findIndex((t) => plain(t) === plain(q.o[q.a]));
    await p.locator('#opts .opt-btn').nth((right + 1) % 4).click();
    const v = await p.textContent('.fb-verdict'); if (!v.includes('正解: ' + 'ABCD'[right])) ng(`${q.id} 記号ずれ ${v} 実際は${'ABCD'[right]}`);
    if (i < 19) await p.click('#nextBtn');
  }
}
// 5. 幅320でも、ホーム・設定・難問の表示が横にはみ出さない
{
  const ids = [...Q.values()].filter((q) => q.lv === 4).map((q) => q.id);
  const p = await open(old({ resume: { mode: 'field', label: '表示', ids, idx: 0, log: [], startedAt: Date.now(), overallEndAt: null } }), { width: 320, height: 568 });
  const over = () => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  if (await over() > 0) ng('ホームが横にはみ出す'); if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/scoa-home.png', fullPage: true });
  await p.click('#btnSettings'); if (await over() > 0) ng('設定が横にはみ出す'); if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/scoa-set.png' });
  await p.click('#settingsBack'); await p.click('#btnResume');
  for (let i = 0; i < ids.length; i++) { await p.evaluate(() => document.querySelector('#opts .opt-btn').click()); const o = await p.evaluate(() => Math.max(document.documentElement.scrollWidth - innerWidth, document.getElementById('quizScroll').scrollWidth - document.getElementById('quizScroll').clientWidth)); if (o > 0) ng(`${ids[i]} 横にはみ出し ${o}`); if (process.env.SHOTS && [0, 44, 47].includes(i)) await p.screenshot({ path: `${process.env.SHOTS}/scoa-${ids[i]}.png` }); await p.evaluate(() => document.getElementById('nextBtn').click()); }
}
await br.close(); console.log(bad ? `NG ${bad}件` : 'SCOAトレーナー 合格'); process.exit(bad ? 1 : 0);
