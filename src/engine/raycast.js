/**
 * 3D-DDA (Amanatides & Woo) アルゴリズムによる高精度ボクセルレイキャスト
 *
 * @param {{x:number, y:number, z:number}} origin レイ開始位置（カメラのワールド座標）
 * @param {{x:number, y:number, z:number}} dir 正規化済みの視線方向ベクトル
 * @param {number} maxDist 最大リーチ距離
 * @param {(x:number, y:number, z:number) => boolean} isSolid 指定ボクセルが固体かどうか
 * @returns {{ x:number, y:number, z:number, nx:number, ny:number, nz:number, dist:number } | null}
 */
export function raycastVoxel(origin, dir, maxDist, isSolid) {
  let x = Math.floor(origin.x);
  let y = Math.floor(origin.y);
  let z = Math.floor(origin.z);

  const stepX = dir.x > 0 ? 1 : dir.x < 0 ? -1 : 0;
  const stepY = dir.y > 0 ? 1 : dir.y < 0 ? -1 : 0;
  const stepZ = dir.z > 0 ? 1 : dir.z < 0 ? -1 : 0;

  const tDeltaX = stepX !== 0 ? Math.abs(1 / dir.x) : Infinity;
  const tDeltaY = stepY !== 0 ? Math.abs(1 / dir.y) : Infinity;
  const tDeltaZ = stepZ !== 0 ? Math.abs(1 / dir.z) : Infinity;

  let tMaxX =
    stepX > 0
      ? (x + 1 - origin.x) * tDeltaX
      : stepX < 0
        ? (origin.x - x) * tDeltaX
        : Infinity;

  let tMaxY =
    stepY > 0
      ? (y + 1 - origin.y) * tDeltaY
      : stepY < 0
        ? (origin.y - y) * tDeltaY
        : Infinity;

  let tMaxZ =
    stepZ > 0
      ? (z + 1 - origin.z) * tDeltaZ
      : stepZ < 0
        ? (origin.z - z) * tDeltaZ
        : Infinity;

  let dist = 0;
  let nx = 0;
  let ny = 0;
  let nz = 0;

  // 最大ステップ数の安全上限
  const maxSteps = Math.ceil(maxDist * 3) + 8;

  for (let i = 0; i < maxSteps; i++) {
    if (tMaxX < tMaxY && tMaxX < tMaxZ) {
      dist = tMaxX;
      tMaxX += tDeltaX;
      x += stepX;
      nx = -stepX;
      ny = 0;
      nz = 0;
    } else if (tMaxY < tMaxZ) {
      dist = tMaxY;
      tMaxY += tDeltaY;
      y += stepY;
      nx = 0;
      ny = -stepY;
      nz = 0;
    } else {
      dist = tMaxZ;
      tMaxZ += tDeltaZ;
      z += stepZ;
      nx = 0;
      ny = 0;
      nz = -stepZ;
    }

    if (dist > maxDist) break;

    if (isSolid(x, y, z)) {
      return { x, y, z, nx, ny, nz, dist };
    }
  }

  return null;
}
