// 部品を面に置く（SPEC 3-2 の重ね順の式）。
//   put(parent, obj, { id, x, y, lv, scope }) → obj
//   scope: 'layer'（層と carrier。既定）/ 'cover'（表紙の外）/ 'wall'（奥の壁）
// x, y は parent の座標。obj の原点をそこへ置くだけ（cut の anchor:'bottom' なら下辺の中央）。
// 軸がある部品は、軸の位置に置く Group を obj にし、紙は Group の中でずらす（SPEC 3-2）。
export function zOf(lv, scope = 'layer', id = '') {
  const frac = (((parseInt(String(id).slice(1), 10) || 0) % 5) * 0.0012);
  if (scope === 'wall') return lv * 0.03;
  if (scope === 'cover') return lv * 0.02 + frac;
  if (scope === 'layer') return lv * 0.032 + frac;
  throw new Error('put: scope が違う ' + scope);
}

export function put(parent, obj, { id, x = 0, y = 0, lv = 0, scope = 'layer' }) {
  obj.position.set(x, y, zOf(lv, scope, id));
  obj.name = id;
  parent.add(obj);
  return obj;
}
