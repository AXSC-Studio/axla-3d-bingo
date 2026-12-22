// リセットの確認ポップアップ（Shift+R かデバッグパネルのボタンで開く）。全角カタカナ「リセット」と完全一致するまで実行できない。
// 文言は、ここだけに置く。ブラウザの alert・confirm・prompt は使わない。
const WORD = 'リセット';

export function buildReset(hud, onRun) {
  const el = document.createElement('div');
  el.id = 'reset'; el.hidden = true;
  const msg = document.createElement('div');
  msg.id = 'reset-msg';
  const l1 = document.createElement('p'), l2 = document.createElement('p');
  msg.append(l1, l2);
  const input = document.createElement('input');
  input.id = 'reset-input'; input.type = 'text'; input.autocomplete = 'off'; input.spellcheck = false;
  const row = document.createElement('div');
  row.className = 'row';
  const run = document.createElement('button'), cancel = document.createElement('button');
  run.id = 'reset-run'; run.type = 'button'; run.textContent = '実行'; run.disabled = true;
  cancel.id = 'reset-cancel'; cancel.type = 'button'; cancel.textContent = 'キャンセル';
  row.append(cancel, run);
  el.append(msg, input, row);
  hud.appendChild(el);

  const matches = () => input.value === WORD;
  const sync = () => { run.disabled = !matches(); };
  const close = () => { el.hidden = true; input.value = ''; sync(); input.blur(); };
  const fire = () => { if (!matches()) return; close(); onRun(); };

  input.addEventListener('input', sync);
  input.addEventListener('keydown', e => {
    if (e.code !== 'Enter' && e.key !== 'Enter') return;
    if (e.isComposing || e.keyCode === 229) return;       // 日本語入力の確定の Enter では実行しない
    e.preventDefault();
    fire();
  });
  run.addEventListener('click', fire);
  cancel.addEventListener('click', close);

  return {
    isOpen: () => !el.hidden,
    open(count) {
      l1.textContent = `全部の記録を消します（出た数字 ${count} 個）`;
      l2.textContent = `確認のため『${WORD}』と入力してください`;
      input.value = ''; sync();
      el.hidden = false;
      input.focus();
    },
    key(e) { if (e.code === 'Escape' || e.key === 'Escape') close(); },
  };
}
