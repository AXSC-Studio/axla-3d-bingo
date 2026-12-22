// 左下のデバッグパネル（D キーで開閉。既定は閉じていて、本番では何も見えない）。
// 個数を変えて、履歴・ドラムの円盤・右上の円盤が 30 個・50 個でどう見えるかを確かめるためのもの。
import { MASTER_GAIN } from './sound.js';
import { BGM_GAIN } from './bgm.js';

const BUTTONS = [['p1', '+1'], ['p10', '+10'], ['to30', '30 個にする'], ['to75', '75 個にする'], ['undo', '取り消し'], ['reset', 'リセット'], ['speed', '速さ'], ['table', '全体表'], ['mute', `効果音：オン（${Math.round(MASTER_GAIN * 100)}%）`], ['celebrate', 'お祝い'], ['bgm', `BGM：オン（${Math.round(BGM_GAIN * 100)}%）`]];

// actions：{ p1, p10, ... } の関数
export function buildDebug(hud, actions) {
  const el = document.createElement('div');
  el.id = 'dbg'; el.hidden = true;
  for (const [act, label] of BUTTONS) {
    const b = document.createElement('button');
    b.type = 'button'; b.dataset.act = act; b.textContent = label;
    b.addEventListener('click', () => actions[act]());
    b.addEventListener('keydown', e => e.preventDefault());     // ボタンにフォーカスが残っても Space で押し直さない
    el.appendChild(b);
  }
  hud.appendChild(el);
  return {
    toggle() { el.hidden = !el.hidden; }, isOpen: () => !el.hidden,
    showMute(muted) { el.querySelector('[data-act="mute"]').textContent = muted ? '効果音：オフ' : `効果音：オン（${Math.round(MASTER_GAIN * 100)}%）`; },
    showBgm(on) { el.querySelector('[data-act="bgm"]').textContent = on ? `BGM：オン（${Math.round(BGM_GAIN * 100)}%）` : 'BGM：オフ'; },
  };
}
