import * as THREE from 'three';
import { NUMBER_BLOCKS } from '../config/blocks.js';

const TEX_SIZE = 128;

function createCanvas(size = TEX_SIZE) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  return { canvas, ctx };
}

function makeTexture(canvas, pixelArt = false) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = pixelArt ? THREE.NearestFilter : THREE.LinearFilter;
  texture.minFilter = pixelArt ? THREE.NearestMipmapLinearFilter : THREE.LinearMipmapLinearFilter;
  texture.needsUpdate = true;
  return texture;
}

// 決定論的な簡易擬似乱数（テクスチャのちらつき防止）
function seededRandom(seed) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/**
 * マイクラ風の草原（上面・側面・底面）テクスチャセットを生成
 */
export function createGroundMaterials() {
  const topTex = createGrassTopTexture();
  const sideTex = createGrassSideTexture();
  const dirtTex = createDirtTexture();

  const topMat = new THREE.MeshLambertMaterial({ map: topTex });
  const sideMat = new THREE.MeshLambertMaterial({ map: sideTex });
  const bottomMat = new THREE.MeshLambertMaterial({ map: dirtTex });

  // BoxGeometry の面順: +x, -x, +y, -y, +z, -z
  return [sideMat, sideMat, topMat, bottomMat, sideMat, sideMat];
}

function createGrassTopTexture() {
  const { canvas, ctx } = createCanvas(16);
  const rand = seededRandom(101);
  const greens = ['#63B842', '#6EC44B', '#5CAE3C', '#74CC50', '#54A336'];

  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      ctx.fillStyle = greens[Math.floor(rand() * greens.length)];
      ctx.fillRect(x, y, 1, 1);
    }
  }

  // 30x30のマス目が数えやすいよう、極薄のタイル縁取りを入れる
  ctx.fillStyle = 'rgba(0, 45, 0, 0.08)';
  ctx.fillRect(0, 0, 16, 1);
  ctx.fillRect(0, 0, 1, 16);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
  ctx.fillRect(0, 15, 16, 1);
  ctx.fillRect(15, 0, 1, 16);

  return makeTexture(canvas, true);
}

function createDirtTexture() {
  const { canvas, ctx } = createCanvas(16);
  const rand = seededRandom(202);
  const browns = ['#8B5E3C', '#7F5434', '#976844', '#754B2E', '#9E704C'];

  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      ctx.fillStyle = browns[Math.floor(rand() * browns.length)];
      ctx.fillRect(x, y, 1, 1);
    }
  }

  return makeTexture(canvas, true);
}

function createGrassSideTexture() {
  const { canvas, ctx } = createCanvas(16);
  const rand = seededRandom(303);
  const browns = ['#8B5E3C', '#7F5434', '#976844', '#754B2E'];
  const greens = ['#5EB33E', '#6AC048', '#52A135'];

  // まず全面を土で塗る
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      ctx.fillStyle = browns[Math.floor(rand() * browns.length)];
      ctx.fillRect(x, y, 1, 1);
    }
  }

  // 上部に草が垂れ下がるマイクラ風デザイン
  for (let x = 0; x < 16; x++) {
    const depth = 3 + Math.floor(rand() * 3); // 3〜5px
    for (let y = 0; y < depth; y++) {
      ctx.fillStyle = greens[Math.floor(rand() * greens.length)];
      ctx.fillRect(x, y, 1, 1);
    }
    // 草の下にうっすら影
    ctx.fillStyle = 'rgba(0, 0, 0, 0.18)';
    ctx.fillRect(x, depth, 1, 1);
  }

  return makeTexture(canvas, true);
}

/**
 * ナンバーブロックスのベース面を描画（色＋キューブ枠＋光沢・ベベル）
 */
function drawBlockBase(ctx, block, size = TEX_SIZE) {
  if (block.pattern === 'rainbow') {
    const colors = block.palette;
    const stripeH = size / colors.length;
    colors.forEach((col, i) => {
      ctx.fillStyle = col;
      ctx.fillRect(0, Math.floor(i * stripeH), size, Math.ceil(stripeH) + 1);
    });
  } else if (block.pattern === 'grey3') {
    // ナンバーブロック9の「3色のグレー」を3段の美しい3x3グリッド風ブロックで表現
    const tones = block.palette;
    const cell = size / 3;
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 3; col++) {
        // 3色が対角・段で美しく並ぶパターン
        const toneIndex = (row + col) % 3;
        ctx.fillStyle = tones[toneIndex];
        ctx.fillRect(
          Math.floor(col * cell),
          Math.floor(row * cell),
          Math.ceil(cell),
          Math.ceil(cell)
        );
      }
    }
    // 3x3の内部の細いグリッド線
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.14)';
    ctx.lineWidth = 2;
    for (let i = 1; i < 3; i++) {
      const p = Math.round(i * cell);
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
      ctx.stroke();
    }
  } else {
    // 単色ベース
    ctx.fillStyle = block.color;
    ctx.fillRect(0, 0, size, size);

    // プラスチックキューブのような優しい微細グラデーション
    const grad = ctx.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, 'rgba(255, 255, 255, 0.14)');
    grad.addColorStop(0.45, 'rgba(255, 255, 255, 0.0)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0.12)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }

  // 積み上げたときに1マスごとの区切りがハッキリ分かるベベル＆枠線
  const b = Math.max(4, Math.round(size * 0.055));

  // 上・左のハイライト
  ctx.fillStyle = 'rgba(255, 255, 255, 0.30)';
  ctx.fillRect(0, 0, size, b);
  ctx.fillRect(0, 0, b, size);

  // 下・右のシェード
  ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
  ctx.fillRect(0, size - b, size, b);
  ctx.fillRect(size - b, 0, b, size);

  // 内側のうっすら枠（Numberblocksの連結ブロック感）
  const inset = Math.round(size * 0.11);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
  ctx.lineWidth = 2;
  ctx.strokeRect(inset, inset, size - inset * 2, size - inset * 2);

  // 最外周のくっきり1px〜2px境界線
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.25)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, size - 2, size - 2);
}

/**
 * ブロック中央に数字を描画
 */
function drawBlockNumber(ctx, block, size = TEX_SIZE) {
  ctx.save();
  ctx.font = `900 ${Math.round(size * 0.56)}px "Fredoka", "Nunito", "M PLUS Rounded 1c", "Segoe UI", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const cx = size / 2;
  const cy = size / 2 + size * 0.03;

  // 濃い縁取りでどの色（特に虹色や黄色）でもクッキリ見せる
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(6, Math.round(size * 0.08));
  ctx.strokeStyle = 'rgba(20, 20, 30, 0.55)';
  ctx.strokeText(String(block.number), cx, cy);

  ctx.fillStyle = block.textColor;
  ctx.fillText(String(block.number), cx, cy);
  ctx.restore();
}

/**
 * ナンバーブロックス 1〜9 のキャラをイメージしたかわいい顔を描画
 */
function drawBlockFace(ctx, block, size = TEX_SIZE) {
  ctx.save();
  const s = size / 128;
  const drawEye = (x, y, rx, ry = rx, pupilDx = 0, pupilDy = 0, borderColor = '#1E1E24') => {
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 4 * s;
    ctx.beginPath();
    ctx.ellipse(x * s, y * s, rx * s, ry * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#1E1E24';
    ctx.beginPath();
    ctx.arc((x + pupilDx) * s, (y + pupilDy) * s, Math.min(rx, ry) * 0.48 * s, 0, Math.PI * 2);
    ctx.fill();

    // 目のキラキラ
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc((x + pupilDx - rx * 0.2) * s, (y + pupilDy - ry * 0.22) * s, Math.min(rx, ry) * 0.18 * s, 0, Math.PI * 2);
    ctx.fill();
  };

  const drawSmile = (cx, cy, r, lineWidth = 5, fillMouth = true) => {
    ctx.beginPath();
    ctx.arc(cx * s, cy * s, r * s, 0.12 * Math.PI, 0.88 * Math.PI);
    if (fillMouth) {
      ctx.closePath();
      ctx.fillStyle = '#7A1624';
      ctx.fill();
    }
    ctx.strokeStyle = '#1E1E24';
    ctx.lineWidth = lineWidth * s;
    ctx.lineCap = 'round';
    ctx.stroke();
  };

  switch (block.id) {
    case 1:
      // イチ：チャームポイントの大きなひとつ目＆元気な笑顔
      drawEye(64, 50, 20, 20);
      drawSmile(64, 72, 20, 5, true);
      break;

    case 2:
      // ニ：オレンジに映える紫フレームのめがね風！
      ctx.strokeStyle = '#7B2CBF';
      ctx.lineWidth = 6 * s;
      ctx.beginPath();
      ctx.moveTo(46 * s, 52 * s);
      ctx.lineTo(82 * s, 52 * s);
      ctx.stroke();
      drawEye(42, 52, 16, 16, 1, 0, '#7B2CBF');
      drawEye(86, 52, 16, 16, -1, 0, '#7B2CBF');
      drawSmile(64, 78, 17, 5, true);
      break;

    case 3:
      // サン：赤い3つのジャグリングボタン風の飾り＆ニッコリ
      ctx.fillStyle = '#E52521';
      [42, 64, 86].forEach((bx) => {
        ctx.beginPath();
        ctx.arc(bx * s, 23 * s, 6 * s, 0, Math.PI * 2);
        ctx.fill();
      });
      drawEye(46, 54, 13, 15, 0, 1, '#B31815');
      drawEye(82, 54, 13, 15, 0, 1, '#B31815');
      drawSmile(64, 76, 19, 5, true);
      break;

    case 4:
      // ヨン：四角い目＆四角いまゆげ（スクエア大好き！）
      ctx.fillStyle = '#1B5E20';
      ctx.fillRect(30 * s, 28 * s, 26 * s, 8 * s);
      ctx.fillRect(72 * s, 28 * s, 26 * s, 8 * s);
      [
        [33, 40],
        [75, 40],
      ].forEach(([ex, ey]) => {
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = '#1B5E20';
        ctx.lineWidth = 4 * s;
        ctx.fillRect(ex * s, ey * s, 20 * s, 20 * s);
        ctx.strokeRect(ex * s, ey * s, 20 * s, 20 * s);
        ctx.fillStyle = '#1E1E24';
        ctx.fillRect((ex + 6) * s, (ey + 6) * s, 8 * s, 8 * s);
      });
      ctx.fillStyle = '#1B5E20';
      ctx.fillRect(42 * s, 76 * s, 44 * s, 20 * s);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(46 * s, 79 * s, 36 * s, 6 * s);
      break;

    case 5:
      // ゴ：片目に星（スター）のマーク！
      drawStar(ctx, 84 * s, 50 * s, 5, 22 * s, 10 * s, '#1565C0');
      drawEye(44, 52, 13, 14, 1, 0, '#1565C0');
      drawEye(84, 52, 11, 12, -1, 0, '#1565C0');
      drawSmile(64, 76, 18, 5, true);
      break;

    case 6:
      // ロク：サイコロ風のドットアクセント＋楽しい笑顔
      ctx.fillStyle = 'rgba(255, 255, 255, 0.38)';
      [
        [24, 24],
        [104, 24],
        [24, 104],
        [104, 104],
      ].forEach(([dx, dy]) => {
        ctx.beginPath();
        ctx.arc(dx * s, dy * s, 6 * s, 0, Math.PI * 2);
        ctx.fill();
      });
      drawEye(45, 52, 14, 15, 0, 0, '#341357');
      drawEye(83, 52, 14, 15, 0, 0, '#341357');
      drawSmile(64, 74, 20, 5, true);
      break;

    case 7:
      // ナナ：虹色に映えるハッピーなキラキラ目
      drawEye(44, 50, 14, 15, 1, -1, '#1E1E24');
      drawEye(84, 50, 14, 15, -1, -1, '#1E1E24');
      drawSmile(64, 72, 22, 5, true);
      break;

    case 8:
      // ハチ：オクトブロックのヒーローマスク！
      ctx.fillStyle = '#880E4F';
      ctx.beginPath();
      ctx.roundRect(18 * s, 34 * s, 92 * s, 34 * s, 14 * s);
      ctx.fill();
      drawEye(45, 51, 13, 13, 0, 0, '#1E1E24');
      drawEye(83, 51, 13, 13, 0, 0, '#1E1E24');
      drawSmile(64, 78, 18, 5, true);
      break;

    case 9:
      // キュウ：やさしい四角い目と3色グレーのほっこり笑顔
      ctx.fillStyle = '#2F323A';
      ctx.fillRect(30 * s, 30 * s, 26 * s, 7 * s);
      ctx.fillRect(72 * s, 30 * s, 26 * s, 7 * s);
      drawEye(43, 53, 13, 13, 0, 0, '#2F323A');
      drawEye(85, 53, 13, 13, 0, 0, '#2F323A');
      drawSmile(64, 78, 17, 5, false);
      break;
  }
  ctx.restore();
}

function drawStar(ctx, cx, cy, spikes, outerRadius, innerRadius, color) {
  let rot = (Math.PI / 2) * 3;
  const step = Math.PI / spikes;
  ctx.beginPath();
  ctx.moveTo(cx, cy - outerRadius);
  for (let i = 0; i < spikes; i++) {
    ctx.lineTo(cx + Math.cos(rot) * outerRadius, cy + Math.sin(rot) * outerRadius);
    rot += step;
    ctx.lineTo(cx + Math.cos(rot) * innerRadius, cy + Math.sin(rot) * innerRadius);
    rot += step;
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

/**
 * 指定スタイルで 1〜9 のマテリアル＆ホットバーアイコンを生成
 * 返り値: { materialsById: Map<number, Material|Material[]>, previewsById: Map<number, string> }
 */
export function createNumberBlockAssets(style = 'classic') {
  const materialsById = new Map();
  const previewsById = new Map();

  for (const block of NUMBER_BLOCKS) {
    // ベース面（classic または face の上面/底面用）
    const base = createCanvas(TEX_SIZE);
    drawBlockBase(base.ctx, block, TEX_SIZE);

    if (style === 'classic') {
      const tex = makeTexture(base.canvas, false);
      const mat = new THREE.MeshLambertMaterial({ map: tex });
      materialsById.set(block.id, mat);
      previewsById.set(block.id, base.canvas.toDataURL('image/png'));
    } else if (style === 'number') {
      const numCanvas = createCanvas(TEX_SIZE);
      drawBlockBase(numCanvas.ctx, block, TEX_SIZE);
      drawBlockNumber(numCanvas.ctx, block, TEX_SIZE);
      const numTex = makeTexture(numCanvas.canvas, false);
      const mat = new THREE.MeshLambertMaterial({ map: numTex });
      materialsById.set(block.id, mat);
      previewsById.set(block.id, numCanvas.canvas.toDataURL('image/png'));
    } else if (style === 'face') {
      const faceCanvas = createCanvas(TEX_SIZE);
      drawBlockBase(faceCanvas.ctx, block, TEX_SIZE);
      drawBlockFace(faceCanvas.ctx, block, TEX_SIZE);

      const baseTex = makeTexture(base.canvas, false);
      const faceTex = makeTexture(faceCanvas.canvas, false);
      const baseMat = new THREE.MeshLambertMaterial({ map: baseTex });
      const faceMat = new THREE.MeshLambertMaterial({ map: faceTex });

      // 側面4面に顔、上下はきれいな色面
      materialsById.set(block.id, [faceMat, faceMat, baseMat, baseMat, faceMat, faceMat]);
      previewsById.set(block.id, faceCanvas.canvas.toDataURL('image/png'));
    }
  }

  return { materialsById, previewsById };
}

/**
 * マテリアルとそのテクスチャを安全に解放
 */
export function disposeBlockAssets(assets) {
  if (!assets) return;
  const disposedMaterials = new Set();
  const disposedTextures = new Set();

  for (const matOrArr of assets.materialsById.values()) {
    const list = Array.isArray(matOrArr) ? matOrArr : [matOrArr];
    for (const mat of list) {
      if (disposedMaterials.has(mat)) continue;
      disposedMaterials.add(mat);
      if (mat.map && !disposedTextures.has(mat.map)) {
        disposedTextures.add(mat.map);
        mat.map.dispose();
      }
      mat.dispose();
    }
  }
}
