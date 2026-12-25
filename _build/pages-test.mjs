// ハブ・集団討論・個別面接のページを実ブラウザで検査する（要 Playwright）
// 使い方: NODE_PATH=$(npm root -g) node _build/pages-test.mjs
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const U = (f) => 'file://' + path.resolve(f), SH = process.env.SHOTS;
const br = await chromium.launch(); let bad = 0; const ng = (m) => { bad++; console.log('NG', m); };
const NEW = ['index.html', 'higashiosaka-shudan-toron.html', 'higashiosaka-mensetsu.html'];
const open = async (f, o = {}, at) => { const c = await br.newContext({ viewport: { width: 375, height: 667 }, ...o }); const p = await c.newPage(); p.on('pageerror', (e) => ng(f + ' ' + e.message)); p.on('console', (m) => m.type() === 'error' && ng(f + ' ' + m.text())); p.on('request', (r) => /^https?:/.test(r.url()) && ng(f + ' 外部通信 ' + r.url())); if (at) await p.clock.setFixedTime(new Date(at)); await p.goto(U(f)); return p; };
const jobs = [];

// 1. 幅320・375、明・暗で横にはみ出さない。本文は14px以上、リンク先のファイルと見出しがある
for (const f of NEW) for (const width of [320, 375]) for (const colorScheme of ['light', 'dark']) jobs.push(async () => {
  const p = await open(f, { viewport: { width, height: 667 }, colorScheme });
  await p.evaluate(() => document.querySelectorAll('details').forEach((d) => { d.open = true; }));
  const over = await p.evaluate(() => Math.max(document.documentElement.scrollWidth, ...[...document.querySelectorAll('body *')].filter((e) => e.offsetParent).map((e) => e.getBoundingClientRect().right)) - innerWidth);
  if (over > 0.5) ng(`${f} ${width} はみ出し ${over}`);
  if (SH) await p.screenshot({ path: `${SH}/${f}-${width}-${colorScheme}.png`, fullPage: f === 'index.html' });
  if (width === 320 && colorScheme === 'light') {
    for (const h of await p.evaluate(() => [...document.querySelectorAll('a[href]')].map((a) => a.getAttribute('href')))) {
      if (/^https:\/\//.test(h)) continue; const [file, id] = h.split('#'); const t = file || f;
      if (!fs.existsSync(t)) ng(`${f} リンク切れ ${h}`); else if (id && !(file ? new RegExp(`id="${id}"`).test(fs.readFileSync(t, 'utf8')) : await p.evaluate((x) => !!document.getElementById(x), id))) ng(`${f} 見出しがない ${h}`);
    }
    if (!/noindex/.test(await p.getAttribute('meta[name=robots]', 'content'))) ng(f + ' noindexがない');
  }
  await p.context().close();
});
// 2. ハブ：日付ごとに残り日数の表示が正しい（締切当日、受験期間中、すべて終わった後）
for (const [at, want] of [['2026-12-25T10:00:00+09:00', ['申込締切12日', 'SCOA受験期間（2種）16日']], ['2027-01-06T10:00:00+09:00', ['申込締切本日', 'SCOA受験期間（2種）4日']], ['2027-01-06T18:00:00+09:00', ['SCOA受験期間（2種）4日', '集団討論17日']], ['2027-01-24T10:00:00+09:00', ['SCOA受験期間（2種）受験期間中', 'SCOA性格検査（WEB）1日']], ['2027-02-06T08:00:00+09:00', ['個別面接本日', '合格発表2/12（金）']], ['2027-03-01T10:00:00+09:00', []]]) jobs.push(async () => {
  const p = await open('index.html', { timezoneId: 'Asia/Tokyo' }, at);
  const got = await p.evaluate(() => [...document.querySelectorAll('.count-card')].filter((c) => c.offsetParent).map((c) => c.querySelector('.count-label').textContent + c.querySelector('.count-num').textContent));
  if (JSON.stringify(got) !== JSON.stringify(want)) ng(`${at} ${JSON.stringify(got)}`);
  const n = await p.evaluate(() => [...document.querySelectorAll('.plan-step[open]')].filter((d) => d.offsetParent).length); if (n !== (want.length ? 1 : 0)) ng(`${at} 進め方の開いている段 ${n}`);
  await p.context().close();
});
// 3. チェックとメモが保存され、柏原市ページの記録と混ざらない
jobs.push(async () => {
  const p = await open('higashiosaka-mensetsu.html'); await p.evaluate(() => { document.querySelector('details.qa').open = true; });
  await p.fill('details[data-k=a1] [data-my=tie]', '現場'); await p.check('.chk >> nth=0'); const saved = await p.evaluate(() => localStorage.getItem('higashiosaka-mensetsu-v1'));
  const c2 = await br.newContext(); await c2.addInitScript((v) => localStorage.setItem('higashiosaka-mensetsu-v1', v), saved); const p2 = await c2.newPage(); await p2.goto(U('higashiosaka-mensetsu.html'));
  const r = await p2.evaluate(() => [document.querySelector('[data-my=tie]').value, document.querySelector('.chk').checked, /現場こともあり|現場/.test(document.querySelector('details[data-k=a1] .ans').textContent), document.getElementById('count').textContent, Object.keys(localStorage).join()]);
  if (r[0] !== '現場' || !r[1] || !r[2] || r[3] !== '1 / 62' || r[4] !== 'higashiosaka-mensetsu-v1') ng('保存 ' + JSON.stringify(r)); await p.context().close();
});
// 3b. 何も入れなくても答えが読める。入れると全部の答えに反映され、直した答えは模擬面接にも出て、元に戻せる。前に書いたメモは残る
jobs.push(async () => {
  const c = await br.newContext(); await c.addInitScript(() => localStorage.getItem('higashiosaka-mensetsu-v1') || localStorage.setItem('higashiosaka-mensetsu-v1', JSON.stringify({ chk: {}, memo: { c3: '前のメモ' } }))); const p = await c.newPage(); p.on('pageerror', (e) => ng(e.message)); p.on('dialog', (d) => d.accept()); await p.goto(U('higashiosaka-mensetsu.html'));
  const all = () => p.evaluate(() => Object.fromEntries([...document.querySelectorAll('details.qa')].map((d) => [d.dataset.k, d.querySelector('.ans').textContent]))), junk = (o, w) => { for (const [k, a] of Object.entries(o)) if (/\[\[|\]\]|\|\||[{}]|undefined|null|。。|、。|。、/.test(a) || a.length < 20) ng(`${w} ${k} ${a}`); };
  let a = await all(); junk(a, '未入力'); const need = Object.keys(a).filter((k) => /〔/.test(a[k])).join(); if (need !== 'a2,a4,d3,d6,f1') ng('入力が要る答え ' + need); if (await p.inputValue('#memo-c3') !== '前のメモ') ng('前のメモが消えた');
  const D = new Function('return ' + fs.readFileSync('higashiosaka-mensetsu.html', 'utf8').match(/var FIELDS = (\{[\s\S]*?\n\});/)[1])(), F = Object.keys(D).map((k) => [k, !!D[k].o, D[k].ph && D[k].ph.replace('例：', '')]);
  await p.evaluate(() => document.querySelectorAll('details.qa').forEach((d) => { d.open = true; }));
  for (const [k, s, ph] of F) { const i = p.locator(`[data-my=${k}]`); if (!(await i.count())) ng('入力欄がない ' + k); else if (s) await i.first().selectOption({ index: 1 }); else await i.first().fill(ph + '。'); }
  a = await all(); junk(a, '入力後'); if (Object.values(a).some((x) => /〔/.test(x))) ng('入力後に空欄が残る'); if (SH) fs.writeFileSync(SH + '/answers.txt', Object.entries(a).map((x) => x.join(' ')).join('\n'));
  if (!/電車で40分/.test(a.a4) || !/電車で40分/.test(a.f6) || !/自転車で60分/.test(a.f6)) ng('通勤が反映されない ' + a.f6); if (!/入力が終わりました/.test(await p.textContent('#mineCount'))) ng('入力数 ' + await p.textContent('#mineCount'));
  const b1 = p.locator('details[data-k=b1]'); await b1.getByText('自分の言葉に直す', { exact: true }).click(); await b1.locator('.edit textarea').fill('山田です。<b>よろしく</b>'); await b1.getByText('保存する').click();
  if (await b1.locator('.ans').textContent() !== '山田です。<b>よろしく</b>') ng('直した答え'); await p.click('#mStart'); await p.click('#mShow'); if (await p.textContent('#mAns') !== '山田です。<b>よろしく</b>') ng('模擬面接に直した答えが出ない ' + await p.textContent('#mAns'));
  await b1.getByText('元の回答例に戻す').click(); if (!/建設会社/.test(await b1.locator('.ans').textContent())) ng('元に戻らない'); await c.close();
});
// 4. 模擬面接が最後まで動き、必ず出す質問が入る
jobs.push(async () => {
  const p = await open('higashiosaka-mensetsu.html'); await p.click('#mStart'); const qs = [];
  for (let i = 0; i < 12; i++) { qs.push(await p.textContent('#mQ')); await p.click('#mShow'); if (!(await p.textContent('#mAns'))) ng('回答例が空'); await p.click('#mNext'); }
  if (new Set(qs).size !== 12 || !qs.some((q) => /なぜ東大阪市を志望/.test(q)) || !qs.some((q) => /参集/.test(q))) ng('模擬面接の質問 ' + qs); if (await p.locator('#mList li').count() !== 12) ng('模擬面接の結果'); await p.context().close();
});
jobs.push(async () => {
  const c = await br.newContext(); const p = await c.newPage(); await p.clock.install({ time: new Date('2027-01-30T20:00:00+09:00') }); await p.goto(U('higashiosaka-mensetsu.html'));
  await p.click('#mStart'); await p.clock.fastForward(45000); await p.click('#mShow'); await p.clock.fastForward(60000); await p.click('#mNext'); await p.click('#mStop');
  if (!/45秒/.test(await p.textContent('#mSum'))) ng('回答例を読む時間が入る ' + await p.textContent('#mSum')); await c.close();
});
// 開いたまま日付が変わったら、戻ったときに表示が変わる
jobs.push(async () => {
  const c = await br.newContext({ timezoneId: 'Asia/Tokyo' }); const p = await c.newPage(); await p.clock.setFixedTime(new Date('2027-01-06T17:00:00+09:00')); await p.goto(U('index.html')); await p.clock.setFixedTime(new Date('2027-01-08T09:00:00+09:00'));
  await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  const r = await p.evaluate(() => [document.getElementById('countLabel0').textContent, document.querySelectorAll('.plan-step').length, document.querySelector('.plan-step[open] summary').textContent]);
  if (!/SCOA/.test(r[0]) || r[1] !== 5 || !/^1\/7/.test(r[2])) ng('日付が変わった後の表示 ' + r); await c.close();
});
// 5. 討論の練習：全段階が指定の時間に合う。画面を閉じている間に過ぎた段階は飛ばす
for (const len of ['30', '40', '60']) jobs.push(async () => {
  const c = await br.newContext(); const p = await c.newPage(); p.on('pageerror', (e) => ng(e.message)); await p.clock.install({ time: new Date('2027-01-18T20:00:00+09:00') }); await p.goto(U('higashiosaka-shudan-toron.html'));
  await p.selectOption('#dLen', len); await p.click('#dAll'); await p.clock.fastForward(5 * 60000);
  if (!/^2\/7/.test(await p.textContent('#dPhase'))) ng(len + '分 5分後の段階 ' + await p.textContent('#dPhase'));
  await p.clock.fastForward((+len - 6) * 60000); if (!/^7\/7/.test(await p.textContent('#dPhase')) || !(await p.isVisible('#dRun'))) ng(len + '分 終了1分前');
  await p.clock.fastForward(61000); if (!(await p.isVisible('#dEnd')) || await p.isVisible('#dRun')) ng(len + '分 終わらない'); await c.close();
});
// 6. オフライン用の一覧に、全ページが入っている
{ const sw = fs.readFileSync('sw.js', 'utf8'); for (const f of [...NEW, 'scoa-trainer.html', 'scoa-jimu.html']) if (!sw.includes(`'./${f}'`)) ng('sw.js にない ' + f); const v = fs.readFileSync('_build/VERSION', 'utf8').trim(); for (const f of ['index.html', 'scoa-jimu.html', 'scoa-trainer.html', 'sw.js']) if (!fs.readFileSync(f, 'utf8').includes(v)) ng('版が違う ' + f); }
const q = jobs.slice(); await Promise.all(Array.from({ length: 6 }, async () => { while (q.length) await q.shift()(); }));
await br.close(); console.log(bad ? `NG ${bad}件` : 'ハブ・集団討論・個別面接 合格'); process.exit(bad ? 1 : 0);
