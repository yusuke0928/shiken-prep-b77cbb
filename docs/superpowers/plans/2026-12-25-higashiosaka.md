# 東大阪市向け更新 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** 対策一式を東大阪市・上級土木向けに切り替え、SCOAの難易度を上げる。
**Architecture:** 依存ゼロの単一HTML群。SCOAトレーナーは `_build/bank/*.js` を `build.mjs` が注入して生成。新ページは既存の `kashiwara-toujitsu-mondo.html` の見た目を踏襲する。
**Tech Stack:** 素のHTML/CSS/JS、Node（検査・ビルド）、Playwright（画面確認）
**Spec:** docs/superpowers/specs/2026-12-25-higashiosaka-design.md

## Global Constraints
- 外部リソース参照ゼロ、スマホ幅320pxで横スクロールなし、本文16px以上、ダークモード対応
- localStorage の既存キーは変更しない
- 日付・配点は設計書の値をそのまま使う

## Review Focus
- 以前の版で「標準」を使っていた人が開いた → 一度だけ「本番対策」に切り替わり、その後の選択は保存される
- 途中まで解いた「前回の続き」がある状態で更新された → 続きから再開できる
- 難問だけの設定で、難問がない小分野を選んだ → 空にならず全問から出る
- 日程がすべて過ぎた／当日になった → 残り日数の表示が崩れない
- 選択肢シャッフル中の不正解表示 → 画面に出ている記号で正解を示す（既存の不具合）

### Task 1: 事務能力トレーナー「本番対策」
Files: scoa-jimu.html, _build/jimu-test.mjs（新規）
- [ ] 各難易度で全分野を大量生成し、正解が1つ・選択肢に重複なし・答えの再計算が一致することを検査
- [ ] `lvl:'max'` を追加し既定にする（移行フラグ `lv3:1`）
### Task 2: 基礎能力の難問120問
Files: _build/bank/nanmon.js, _build/check.mjs, _build/SPEC-bank.md
- [ ] 配分は 言語20・数理25・論理25・英語30・常識20、`lv:4`
- [ ] 数理・論理は答えを総当たり等で独立に検算
### Task 3: 出題の難易度設定
Files: _build/app-shell.html
- [ ] `settings.level`：`all`／`mid`（lv2以上）／`hard`（lv3以上・既定）
- [ ] 不正解表示の記号を直す
### Task 4: 集団討論ページ　Files: higashiosaka-shudan-toron.html
### Task 5: 個別面接ページ　Files: higashiosaka-mensetsu.html
### Task 6: ハブ・README・sw・manifest・版　Files: index.html, sw.js, manifest.webmanifest, README.md, _build/*
### Task 7: 全ページを実ブラウザで確認し、独立レビューを1回受ける
