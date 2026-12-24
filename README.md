# axla-3d-bingo — Christmas Bingo

[English](#english) ・ [日本語](#日本語) ・ [中文](#中文) ｜ Card: https://axsc-studio.github.io/axla-3d-bingo/card.html

## English

A bingo machine for a year-end party. A paper-craft Christmas card opens up and becomes the drum. The host draws on a laptop with a projector (`index.html`), and guests play on their phones (`card.html`).

Built with HTML, CSS, JavaScript (ES modules, no build step) and three.js. The artwork is drawn in code with Canvas 2D, sound is synthesized with the Web Audio API, and the disc physics and QR encoder are written from scratch. Made with Claude Code.

**Start:** double-click `start.command`, or run `python3 -m http.server 8765 --bind 127.0.0.1` here and open http://127.0.0.1:8765/index.html. Controls are in `OPERATION.md`.

## 日本語

年末の会で使うビンゴです。紙工芸風のクリスマスカードがそのまま抽選機になります。ホストはノートPCとプロジェクター（`index.html`）で抽選し、参加者はスマホのカード（`card.html`）で遊びます。

HTML・CSS・JavaScript（ES Modules、ビルドなし）と three.js で作っています。絵は Canvas 2D でコードから描き、音は Web Audio API で合成し、円盤の物理演算と QR コードの生成は自作です。Claude Code で作りました。

**起動：** `start.command` をダブルクリック。または、このフォルダで `python3 -m http.server 8765 --bind 127.0.0.1` を実行して http://127.0.0.1:8765/index.html を開きます。操作は `OPERATION.md` を見てください。

## 中文

用于年末聚会的宾果抽奖机。纸艺风格的圣诞贺卡展开后就是抽奖转盘。主持人用笔记本电脑和投影仪（`index.html`）抽号，参加者用手机上的卡片（`card.html`）参与。

使用 HTML、CSS、JavaScript（ES Modules，无需构建）和 three.js 开发。画面由 Canvas 2D 代码绘制，声音由 Web Audio API 合成，圆片物理模拟和二维码生成器均为自行编写。使用 Claude Code 制作。

**启动：** 双击 `start.command`，或在本文件夹运行 `python3 -m http.server 8765 --bind 127.0.0.1` 后打开 http://127.0.0.1:8765/index.html 。操作方法见 `OPERATION.md`。

## Play ・ 遊び方 ・ 玩法

No install ・ インストール不要 ・ 无需安装

1. Host ・ 主催 ・ 主持：open https://axsc-studio.github.io/axla-3d-bingo/ on a laptop ・ PC（キーボード必須）で開く ・ 用带键盘的电脑打开。
2. **F** = full screen ・ 全画面 ・ 全屏。Guests scan the QR ・ 参加者は QR を読む ・ 参加者扫码。
3. **Space** = draw ・ 抽選 ・ 抽号。**H** = drawn numbers（check a BINGO ・ BINGO の確認 ・ 核对中奖）。
4. New round ・ 次の回 ・ 下一轮：guests scan the QR again ・ 参加者が QR を読み直す ・ 参加者重新扫码。

## Controls ・ 操作コマンド ・ 操作指令

| Key ・ キー ・ 按键 | Action ・ 動き ・ 作用 |
|---|---|
| `Space`, click ・ クリック ・ 点击 | Draw ・ 抽選 ・ 抽号 |
| `Backspace` | Undo the last draw ・ 直前の抽選を取り消す ・ 撤销上一次 |
| `H`（`Esc` closes ・ 閉じる ・ 关闭） | Drawn numbers, no drawing while open ・ 出た数字の一覧（開いている間は抽選しない） ・ 已抽号码（打开时不能抽号） |
| `C` | Confetti ・ 紙吹雪でお祝い ・ 彩纸庆祝 |
| `B` | Music on/off ・ BGM オン／オフ ・ 背景音乐开关 |
| `M` | Mute all ・ すべてミュート ・ 全部静音 |
| `F` | Full screen ・ 全画面 ・ 全屏 |
| `Shift+R` | Start over, type 「リセット」 to confirm ・ 最初から（「リセット」と入力） ・ 重新开始（输入「リセット」） |
| `D` | Debug panel, changes the draw record ・ デバッグ用（記録が変わるので本番では使わない） ・ 调试面板（正式场合勿用） |
| `Shift+D` → 「はい」 | Hidden dummy mode ・ 隠しのダミーモード ・ 隐藏的伪装模式 |
| `Shift+R`（dummy mode ・ ダミー中 ・ 伪装模式中） | Sleigh reveal back to the real screen, record kept ・ そりの演出で本物に戻る（記録は残る） ・ 雪橇演出回到真画面（记录保留） |

- Dummy mode ・ ダミー中 ・ 伪装模式中：`Space`, click, `Backspace`, `H`, `Esc`, `M`, `F`, `Shift+R` work ・ 使える ・ 可用。`C`, `B`, `D` do not ・ 効かない ・ 无效。
- Debug buttons ・ デバッグのボタン ・ 调试按钮：+1・+10（add ・ 增加）・30 個・75 個（set count ・ 设为指定个数）・取り消し（undo ・ 撤销）・リセット（reset ・ 重置）・速さ（fast-forward ・ 快进）・全体表（number list ・ 号码表）・効果音（sound ・ 音效）・お祝い（confetti ・ 庆祝）・BGM（music ・ 背景音乐）。
- Dialogs ・ 確認画面 ・ 确认窗口：`Esc` or 「キャンセル」 cancels ・ やめる ・ 取消。Reset ・ リセット ・ 重置：type 「リセット」, then `Enter` or 「実行」 ・ 入力して実行 ・ 输入后执行。
- Reopen with a record ・ 記録がある状態で開き直すと ・ 有记录时重新打开：「続きから」(continue ・ 继续，`Enter` / `Space` / `Esc`) or 「新しく始める」(erases the record at once ・ すぐに記録を消す ・ 立即清除记录)。
- Phone card ・ スマホのカード ・ 手机卡片：tap a number to mark, tap again to unmark ・ タップで印、もう一度で外す ・ 点击标记，再点取消。Five in a row = BINGO ・ 一列そろうと BINGO ・ 连成一线即 BINGO。

## Structure ・ 構成 ・ 结构

| Path | Role ・ 役割 ・ 作用 |
|---|---|
| `js/main.js`, `stage.js`, `popup.js`, `time.js`, `quality.js` | Setup ・ 組み立て ・ 初始化 |
| `js/game.js`, `order.js`, `save.js`, `round.js`, `ui.js`, `reset.js` | Draw logic ・ 抽選 ・ 抽号逻辑 |
| `js/drum.js`, `disc-physics.js` | Drum ・ ドラム ・ 转盘 |
| `js/topdisc.js`, `history.js`, `stand.js`, `table.js`, `debug.js` | Numbers ・ 数字の表示 ・ 号码显示 |
| `js/santa.js`, `deer.js`, `cheer.js`, `snow.js`, `confetti.js`, `confetti-plan.js` | Characters ・ 登場物 ・ 角色特效 |
| `js/dummy.js`, `sleigh.js`, `magic.js`, `flight.js` | Reveal show ・ 演出 ・ 揭晓演出 |
| `js/art-cover.js`, `art-scenery.js`, `cut.js`, `paper.js`, `backpaper.js`, `shade.js`, `glow.js`, `text.js`, `put.js`, `billboard.js`, `lib.js` | Paper art ・ 絵と紙 ・ 纸艺 |
| `js/qr.js`, `qrview.js`, `sound.js`, `bgm.js` | QR, sound ・ QRと音 ・ 二维码与声音 |

**Tests:** `node tests/m8-static.test.mjs` (each `tests/*.test.mjs`, no browser). `tests/*.html` run in a browser with the local server.

**Credits:** [three.js](https://github.com/mrdoob/three.js) (MIT), [postprocessing](https://github.com/pmndrs/postprocessing) (Zlib), Playfair Display and Sarabun fonts (SIL OFL 1.1). Sponsor logos belong to their owners.

**Origin ・ 由来 ・ 来源:** the paper-craft look and parts of the code come from [axla-holiday-card](https://github.com/AXSC-Studio/axla-holiday-card), which was inspired by, and partly derived from, [Felix Rieseberg](https://github.com/felixrieseberg)'s Signable E-Card. Not affiliated with or endorsed by the original author. No license is granted to reuse the code ・ コードの再利用は許可していません ・ 代码未授权再利用。
