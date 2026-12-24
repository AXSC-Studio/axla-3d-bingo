// 参加者用カードの QR コード。いつも左上、本の外側（左の余白）に出す。白地に濃色で、クワイエットゾーンは 4 モジュール。URL の文字は出さない。
import { encodeQr } from './qr.js';

const CARD_URL = 'https://axsc-studio.github.io/axla-3d-bingo/card.html';
const QUIET = 4;       // 余白（モジュール数）。規格の最小
const PX = 8;          // 1 モジュールの画素数（整数）。画面には余白の幅いっぱいに縮めて出す

export function buildQrView(hud, round) {
  const el = document.createElement('div');
  el.id = 'qr';
  const canvas = document.createElement('canvas');
  el.appendChild(canvas);
  hud.appendChild(el);

  let info;
  const set = id => {                    // 回の番号が変わるたびに描き直す
    const qr = encodeQr(`${CARD_URL}?g=${id}`), n = qr.size + 2 * QUIET;
    canvas.width = canvas.height = n * PX;
    const g = canvas.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, canvas.width, canvas.height);
    g.fillStyle = '#111';
    for (let y = 0; y < qr.size; y++) for (let x = 0; x < qr.size; x++) if (qr.modules[y][x]) g.fillRect((x + QUIET) * PX, (y + QUIET) * PX, PX, PX);
    info = { version: qr.version, size: qr.size, quiet: QUIET, px: PX };
  };
  set(round);

  return { set, layout: () => ({ ...info }) };
}
