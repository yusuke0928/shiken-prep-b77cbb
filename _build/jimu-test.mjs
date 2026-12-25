// 事務能力トレーナーの問題生成を大量に回して検査する（要 Playwright）
// 使い方: NODE_PATH=$(npm root -g) node _build/jimu-test.mjs
import { createRequire } from 'node:module';
import path from 'node:path';
import os from 'node:os';
const { chromium } = createRequire(import.meta.url)('playwright');
const url = 'file://' + path.resolve('scoa-jimu.html');
const br = await chromium.launch(); let bad = 0;
const ng = (m) => { bad++; console.log('NG', m); };

const jobs = [];
// 1. 生成の検査：選択肢に重複がない・正解が範囲内・計算は式から解き直して一致
const SEC = ['shogo', 'bunrui', 'gengo', 'keisan', 'dokuzu', 'kioku'];
for (const lvl of ['max', 'hard', 'std']) for (const sec of SEC) jobs.push(async () => {
  const p = await br.newPage(); p.on('pageerror', (e) => ng('pageerror ' + e.message)); await p.goto(url);
  const r = await p.evaluate(([lvl, sec]) => {
    const J = window.__jimu, out = { errs: [], n: {}, pos: {} };
    const val = (s) => { const m = String(s).split('/'); return m.length === 2 ? m[0] / m[1] : +s; };
    const js = (e) => e.replace(/[（]/g, '(').replace(/[）]/g, ')').replace(/＋/g, '+').replace(/−/g, '-').replace(/×/g, '*').replace(/÷/g, '/');
    {
      J.state.lvl = lvl;
      for (const s of J.SECS.filter((x) => x.id === sec)) {
        const k = lvl + ':' + s.id; out.n[k] = 0; out.pos[k] = {};
        const N = s.gen ? 4000 : 500;
        for (let i = 0; i < N; i++) {
          const qs = s.gen ? [s.gen()] : J.newMemo().qs;
          for (const q of qs) {
            out.n[k]++;
            const a = [].concat(q.ans);
            if (new Set(q.opts).size !== q.opts.length || a.some((x) => !(x >= 0 && x < q.opts.length)) || /undefined|NaN/.test(q.prompt + q.stim + q.opts)) out.errs.push(k + ' ' + q.prompt + ' ' + JSON.stringify(q.opts) + a);
            a.forEach((x) => { out.pos[k][x] = (out.pos[k][x] || 0) + 1; });
            if (s.id === 'keisan') {
              let e = q.stim.replace(/<[^>]+>/g, ''); const v = val(q.opts[q.ans]);
              const chk = (x) => { if (e.includes('□')) { const [l, rr] = js(e).split('＝'); return Math.abs(eval(l.replace('□', '(' + x + ')')) - +rr) < 1e-6; }
                let m = /^(\d+) の ([\d]+)％(引き)?$/.exec(e.trim()); if (m) return Math.abs((m[3] ? m[1] * (100 - m[2]) / 100 : m[1] * m[2] / 100) - x) < 1e-6; return Math.abs(eval(js(e)) - x) < 1e-6; };
              if (q.opts.filter((o) => chk(val(o))).length !== 1 || !chk(v)) out.errs.push(k + ' 計算不一致 ' + e + ' ' + q.opts + ' ans=' + q.opts[q.ans]);
            }
            if (s.id === 'shogo' && /<table/.test(q.stim)) {
              const d = document.createElement('div'); d.innerHTML = q.stim;
              const rows = [...d.querySelectorAll('tr')].slice(1).map((t) => [...t.children].map((c) => c.textContent).slice(-2));
              const df = rows.map((x, i) => (x[0] !== x[1] ? i : -1)).filter((x) => x >= 0);
              const okk = /項目/.test(q.prompt) ? (df.length === 0 ? q.ans === 5 : df.length === 1 && q.ans === df[0]) : q.ans === df.length;
              if (!okk) out.errs.push(k + ' 照合不一致 ' + q.stim);
            }
          }
        }
      }
    }
    return out;
  }, [lvl, sec]);
  r.errs.slice(0, 15).forEach(ng); if (r.errs.length > 15) ng('ほか ' + (r.errs.length - 15) + '件');
  console.log('生成', lvl, sec, r.n[lvl + ':' + sec], '正解位置', JSON.stringify(r.pos[lvl + ':' + sec]));
  if (!(r.n[lvl + ':' + sec] >= 3000)) ng('生成数が足りない ' + lvl + sec);
  await p.close();
});
// 2. 難易度の引き継ぎ：v14以前の記録は一度だけ「本番対策」になり、その後の選択は残る。成績も残る
// （負荷がかかると再読み込みまでに書き込みが間に合わないことがあるので、これだけは先に単独で動かす）
await (async () => {
  const c = await br.newContext(); const p = await c.newPage(); await p.goto(url);
  await p.evaluate(() => localStorage.setItem('scoa-jimu-v1', JSON.stringify({ v: 1, hist: { shogo: [{ t: 1, dur: 240, n: 9, c: 8, lvl: 'std' }] }, dur: 240, lvl: 'std' })));
  await p.reload(); const on = () => p.evaluate(() => document.querySelector('#lvlSeg [aria-pressed="true"]').dataset.lvl);
  if (await on() !== 'max') ng('旧記録が本番対策に切り替わらない');
  await p.click('[data-lvl="std"]'); await p.reload(); if (await on() !== 'std') ng('選んだ難易度が保存されない');
  if (!/8\/9/.test(await p.textContent('#secList'))) ng('旧記録の成績が消えた');
  await c.close();
})();
// 3. 画面：幅320と375で、横にはみ出さない・本番対策の全分野が最後まで動く
for (const w of [320, 375]) for (const s of SEC) jobs.push(async () => {
  const c = await br.newContext({ viewport: { width: w, height: 600 }, isMobile: true, hasTouch: true }); const p = await c.newPage(); p.on('pageerror', (e) => ng('pageerror ' + e.message)); await p.goto(url);
  {
    await p.click(`[data-sec="${s}"]`); let over = 0;
    for (let i = 0; i < 60; i++) {
      over = Math.max(over, await p.evaluate(() => Math.max(document.documentElement.scrollWidth, ...[...document.querySelectorAll('#stim *, #opts *')].map((e) => e.getBoundingClientRect().right)) - innerWidth));
      if (process.env.SHOTS && i < 6) await p.screenshot({ path: `${process.env.SHOTS}/jimu-${w}-${s}-${i}.png`, fullPage: true });
      await p.evaluate(() => { const n = document.getElementById('btnNext'), f = document.getElementById('fb'); if (!f.hidden) return n.click(); const o = document.querySelector('#opts .opt:not([disabled]):not(.sel)'); if (o) o.click(); }); if (i % 3 === 0) await p.waitForTimeout(230);
    }
    if (over > 0.5) ng(`幅${w} ${s} 横にはみ出し ${over.toFixed(1)}px`);
    p.once('dialog', (d) => d.accept()); await p.click('#btnQuit');
  }
  await c.close();
});
// 画面の検査はほとんど待ち時間なので、CPUの数の2倍まで同時に動かす
const queue = jobs.slice(); await Promise.all(Array.from({ length: Math.min(os.cpus().length * 2, 8) }, async () => { while (queue.length) await queue.shift()(); }));
await br.close(); console.log(bad ? `NG ${bad}件` : '事務能力トレーナー 合格'); process.exit(bad ? 1 : 0);
