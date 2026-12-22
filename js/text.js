// 文字と Axla の印（canvas に描く）。書体は main.js が読み込みを確かめてから組み立てる。
// fitText は下地コード（原作を読んで書いた練習用）の art-cover.js と同じ: 文字を「大文字の高さ」と「全体の幅」に合わせて置く。
//   fitText(ctx, text, cx, baseline, capPx, widthPx, font, weight, mode='fill'|'stroke')
//   font は '"Playfair Display"' か 'Sarabun'。単位は ctx の論理座標。
export function fitText(c, text, cx, baseline, cap, width, font, weight = 400, mode = 'fill') {
  c.save();
  c.textAlign = 'left'; c.textBaseline = 'alphabetic';
  c.font = `${weight} 100px ${font}`;
  const size = (cap / (c.measureText('H').actualBoundingBoxAscent || 70)) * 100;
  c.font = `${weight} ${size}px ${font}`;
  const chars = [...text], adv = chars.map(ch => c.measureText(ch).width);
  const natural = adv.reduce((a, b) => a + b, 0);
  let gap = (width - natural) / Math.max(1, chars.length - 1), sx = 1;
  const minGap = size * 0.02;
  if (gap < minGap) { gap = minGap; sx = width / (natural + gap * (chars.length - 1)); }
  c.translate(cx - width / 2, baseline); c.scale(sx, 1);
  let x = 0;
  chars.forEach((ch, i) => { c[mode + 'Text'](ch, x, 0); x += adv[i] + gap; });
  c.restore();
}
