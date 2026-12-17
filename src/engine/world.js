import * as THREE from 'three';
import { WORLD_CONFIG } from '../config/world.js';
import { NUMBER_BLOCKS } from '../config/blocks.js';
import {
  createGroundMaterials,
  createNumberBlockAssets,
  disposeBlockAssets,
} from './textures.js';

const GROUND_SENTINEL = 255;

/**
 * 30×30 ボクセルワールドのデータ・レンダリング・保存を管理するクラス
 */
export class VoxelWorld {
  constructor(scene, initialStyle = 'classic') {
    this.scene = scene;
    this.sizeX = WORLD_CONFIG.SIZE_X;
    this.sizeZ = WORLD_CONFIG.SIZE_Z;
    this.maxY = WORLD_CONFIG.MAX_Y;
    this.height = this.maxY + 1; // y = 0 (地面) 〜 maxY

    // フラットな配列で高速参照: 0=空気, 1..9=ナンバーブロックス, 255=地面
    this.data = new Uint8Array(this.sizeX * this.height * this.sizeZ);
    this.placedCount = 0;

    this.blockGeometry = new THREE.BoxGeometry(1, 1, 1);
    this.style = initialStyle;
    this.assets = createNumberBlockAssets(this.style);

    // ブロック種別 (1..9) ごとに InstancedMesh を1つだけ使う（最大9ドローコール）
    this.instancedMeshes = new Map();
    this.meshCapacities = new Map();
    this.blockCoordsById = new Map();
    this._dummy = new THREE.Object3D();

    this._initGround();
    this._initBlockMeshes();
    this._initTargetHighlight();
    this._initEnvironment();
  }

  _index(x, y, z) {
    return (y * this.sizeZ + z) * this.sizeX + x;
  }

  isInsideXZ(x, z) {
    return x >= 0 && x < this.sizeX && z >= 0 && z < this.sizeZ;
  }

  isInsideBuildBounds(x, y, z) {
    return this.isInsideXZ(x, z) && y >= 1 && y <= this.maxY;
  }

  isInsideWorld(x, y, z) {
    return this.isInsideXZ(x, z) && y >= 0 && y <= this.maxY;
  }

  getBlock(x, y, z) {
    if (!this.isInsideWorld(x, y, z)) return 0;
    return this.data[this._index(x, y, z)];
  }

  isSolid(x, y, z) {
    if (!this.isInsideWorld(x, y, z)) return false;
    return this.data[this._index(x, y, z)] !== 0;
  }

  isGround(x, y, z) {
    return y === 0 && this.isInsideXZ(x, z);
  }

  /**
   * 地面 (y = 0) の 30×30 草原と、浮島に厚みを持たせる土台を構築
   */
  _initGround() {
    const groundMaterials = createGroundMaterials();
    const count = this.sizeX * this.sizeZ;
    const groundMesh = new THREE.InstancedMesh(this.blockGeometry, groundMaterials, count);
    groundMesh.receiveShadow = true;
    groundMesh.castShadow = false;

    let idx = 0;
    for (let z = 0; z < this.sizeZ; z++) {
      for (let x = 0; x < this.sizeX; x++) {
        this.data[this._index(x, 0, z)] = GROUND_SENTINEL;
        this._dummy.position.set(x + 0.5, 0.5, z + 0.5);
        this._dummy.updateMatrix();
        groundMesh.setMatrixAt(idx++, this._dummy.matrix);
      }
    }
    groundMesh.instanceMatrix.needsUpdate = true;
    this.groundMesh = groundMesh;
    this.scene.add(groundMesh);

    // 浮島の底に土＆石の厚みプレートを置いて横から見てもマイクラらしく
    const subSoilGeo = new THREE.BoxGeometry(this.sizeX, 1.2, this.sizeZ);
    const subSoilMat = new THREE.MeshLambertMaterial({ color: '#6E4B32' });
    const subSoil = new THREE.Mesh(subSoilGeo, subSoilMat);
    subSoil.position.set(this.sizeX / 2, -0.6, this.sizeZ / 2);
    this.scene.add(subSoil);

    const bedrockGeo = new THREE.BoxGeometry(this.sizeX - 0.1, 0.7, this.sizeZ - 0.1);
    const bedrockMat = new THREE.MeshLambertMaterial({ color: '#4B4E56' });
    const bedrock = new THREE.Mesh(bedrockGeo, bedrockMat);
    bedrock.position.set(this.sizeX / 2, -1.55, this.sizeZ / 2);
    this.scene.add(bedrock);

    // 30×30 の外周を分かりやすく示す控えめな白ライン（浮島のフチ）
    const borderGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(this.sizeX + 0.04, 1.02, this.sizeZ + 0.04));
    const borderMat = new THREE.LineBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.22,
    });
    const borderLines = new THREE.LineSegments(borderGeo, borderMat);
    borderLines.position.set(this.sizeX / 2, 0.5, this.sizeZ / 2);
    this.scene.add(borderLines);
  }

  _initBlockMeshes() {
    for (const block of NUMBER_BLOCKS) {
      this.blockCoordsById.set(block.id, new Set());
      this._createInstancedMeshFor(block.id, 512);
    }
  }

  _createInstancedMeshFor(blockId, capacity) {
    const oldMesh = this.instancedMeshes.get(blockId);
    if (oldMesh) {
      this.scene.remove(oldMesh);
      oldMesh.dispose();
    }

    const material = this.assets.materialsById.get(blockId);
    const mesh = new THREE.InstancedMesh(this.blockGeometry, material, capacity);
    mesh.count = 0;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;

    this.instancedMeshes.set(blockId, mesh);
    this.meshCapacities.set(blockId, capacity);
    this.scene.add(mesh);
    return mesh;
  }

  /**
   * 狙っているブロックに表示するマイクラ風の黒い選択枠
   */
  _initTargetHighlight() {
    const geo = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.008, 1.008, 1.008));
    const mat = new THREE.LineBasicMaterial({
      color: 0x111118,
      transparent: true,
      opacity: 0.85,
    });
    this.highlightBox = new THREE.LineSegments(geo, mat);
    this.highlightBox.visible = false;
    this.scene.add(this.highlightBox);
  }

  setTargetHighlight(hit) {
    if (!hit) {
      this.highlightBox.visible = false;
      return;
    }
    this.highlightBox.visible = true;
    this.highlightBox.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
  }

  /**
   * 青空・太陽・ふわふわ流れるマイクラ風の雲を作成
   */
  _initEnvironment() {
    this.scene.background = new THREE.Color('#7EC8FF');
    this.scene.fog = new THREE.Fog('#A8DEFF', 55, 135);

    // 鮮やかでポップな発色を保つ明るめライティング
    const hemi = new THREE.HemisphereLight('#EBF7FF', '#78B856', 1.15);
    this.scene.add(hemi);

    const sunLight = new THREE.DirectionalLight('#FFFDF2', 1.35);
    sunLight.position.set(36, 52, 28);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.width = 2048;
    sunLight.shadow.mapSize.height = 2048;
    sunLight.shadow.camera.near = 5;
    sunLight.shadow.camera.far = 130;
    const d = 32;
    sunLight.shadow.camera.left = -d;
    sunLight.shadow.camera.right = d;
    sunLight.shadow.camera.top = d;
    sunLight.shadow.camera.bottom = -d;
    sunLight.shadow.bias = -0.0008;
    sunLight.target.position.set(this.sizeX / 2, 0, this.sizeZ / 2);
    this.scene.add(sunLight);
    this.scene.add(sunLight.target);

    // 影側が暗くなりすぎない補助光
    const fillLight = new THREE.DirectionalLight('#BFE3FF', 0.35);
    fillLight.position.set(-25, 22, -20);
    this.scene.add(fillLight);

    // マイクラ風の四角い太陽
    const sunGeo = new THREE.BoxGeometry(9, 9, 9);
    const sunMat = new THREE.MeshBasicMaterial({ color: '#FFF6B8', fog: false });
    const sunMesh = new THREE.Mesh(sunGeo, sunMat);
    sunMesh.position.set(78, 86, 62);
    this.scene.add(sunMesh);

    // 空を流れるマイクラ風の四角い雲
    this.cloudGroup = new THREE.Group();
    const cloudMat = new THREE.MeshBasicMaterial({
      color: '#FFFFFF',
      transparent: true,
      opacity: 0.88,
      fog: true,
    });

    const cloudSpecs = [
      { x: -12, y: 36, z: -10, w: 12, d: 6 },
      { x: 14, y: 39, z: -18, w: 16, d: 8 },
      { x: 40, y: 35, z: 4, w: 10, d: 7 },
      { x: -18, y: 38, z: 22, w: 14, d: 6 },
      { x: 22, y: 41, z: 34, w: 18, d: 7 },
      { x: 52, y: 37, z: 28, w: 12, d: 5 },
      { x: 4, y: 37, z: 12, w: 9, d: 5 },
      { x: -30, y: 40, z: 44, w: 15, d: 8 },
    ];

    for (const c of cloudSpecs) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(c.w, 1.8, c.d), cloudMat);
      mesh.position.set(c.x, c.y, c.z);
      this.cloudGroup.add(mesh);
    }
    this.scene.add(this.cloudGroup);
  }

  updateEnvironment(dt) {
    if (!this.cloudGroup) return;
    for (const cloud of this.cloudGroup.children) {
      cloud.position.x += dt * 0.85;
      if (cloud.position.x > 75) {
        cloud.position.x = -50;
      }
    }
  }

  /**
   * 指定座標にナンバーブロックス (1..9) を設置（または 0 で削除）
   */
  setBlock(x, y, z, blockId, { skipRebuild = false } = {}) {
    if (!this.isInsideBuildBounds(x, y, z)) return false;

    const idx = this._index(x, y, z);
    const prevId = this.data[idx];
    if (prevId === blockId) return false;

    const key = idx;
    if (prevId >= 1 && prevId <= 9) {
      this.blockCoordsById.get(prevId)?.delete(key);
      this.placedCount = Math.max(0, this.placedCount - 1);
    }

    this.data[idx] = blockId;

    if (blockId >= 1 && blockId <= 9) {
      this.blockCoordsById.get(blockId)?.add(key);
      this.placedCount += 1;
    }

    if (!skipRebuild) {
      if (prevId >= 1 && prevId <= 9) this._rebuildMesh(prevId);
      if (blockId >= 1 && blockId <= 9) this._rebuildMesh(blockId);
    }

    return true;
  }

  removeBlock(x, y, z) {
    const prev = this.getBlock(x, y, z);
    if (prev < 1 || prev > 9) return 0;
    this.setBlock(x, y, z, 0);
    return prev;
  }

  _decodeIndex(idx) {
    const x = idx % this.sizeX;
    const rem = Math.floor(idx / this.sizeX);
    const z = rem % this.sizeZ;
    const y = Math.floor(rem / this.sizeZ);
    return { x, y, z };
  }

  _rebuildMesh(blockId) {
    const coordSet = this.blockCoordsById.get(blockId);
    if (!coordSet) return;

    const needed = coordSet.size;
    let capacity = this.meshCapacities.get(blockId) || 512;
    let mesh = this.instancedMeshes.get(blockId);

    if (needed > capacity) {
      while (capacity < needed) capacity *= 2;
      mesh = this._createInstancedMeshFor(blockId, capacity);
    }

    let i = 0;
    for (const idx of coordSet) {
      const { x, y, z } = this._decodeIndex(idx);
      this._dummy.position.set(x + 0.5, y + 0.5, z + 0.5);
      this._dummy.updateMatrix();
      mesh.setMatrixAt(i++, this._dummy.matrix);
    }

    mesh.count = needed;
    mesh.instanceMatrix.needsUpdate = true;
  }

  rebuildAllMeshes() {
    for (const block of NUMBER_BLOCKS) {
      this._rebuildMesh(block.id);
    }
  }

  /**
   * ブロック見た目スタイル ('classic' | 'number' | 'face') を一括切り替え
   */
  setStyle(style) {
    if (this.style === style) return this.assets;
    const oldAssets = this.assets;
    this.style = style;
    this.assets = createNumberBlockAssets(style);

    for (const block of NUMBER_BLOCKS) {
      const mesh = this.instancedMeshes.get(block.id);
      if (mesh) {
        mesh.material = this.assets.materialsById.get(block.id);
      }
    }

    disposeBlockAssets(oldAssets);
    return this.assets;
  }

  getAssets() {
    return this.assets;
  }

  /**
   * プレイヤーが置いた全ブロックを消去（さら地にする）
   */
  clearAllBlocks() {
    for (let y = 1; y <= this.maxY; y++) {
      for (let z = 0; z < this.sizeZ; z++) {
        for (let x = 0; x < this.sizeX; x++) {
          this.data[this._index(x, y, z)] = 0;
        }
      }
    }
    for (const set of this.blockCoordsById.values()) {
      set.clear();
    }
    this.placedCount = 0;
    this.rebuildAllMeshes();
  }

  /**
   * ナンバーブロックス 1〜9 のおてほん階段（Step Squad の並び）を配置！
   * x = 6, 8, 10, ..., 22 / z = 9 に 1段〜9段のタワーを並べます。
   */
  buildSampleStaircase() {
    const z = 9;
    const startX = 6;
    for (let num = 1; num <= 9; num++) {
      const x = startX + (num - 1) * 2;
      for (let y = 1; y <= num; y++) {
        this.setBlock(x, y, z, num, { skipRebuild: true });
      }
    }
    this.rebuildAllMeshes();
  }

  /**
   * ワールドをコンパクトな JSON オブジェクトへシリアライズ
   */
  serialize() {
    const blocks = [];
    for (const [id, coordSet] of this.blockCoordsById.entries()) {
      for (const idx of coordSet) {
        const { x, y, z } = this._decodeIndex(idx);
        blocks.push([x, y, z, id]);
      }
    }
    return {
      version: 1,
      sizeX: this.sizeX,
      sizeZ: this.sizeZ,
      maxY: this.maxY,
      blocks,
    };
  }

  /**
   * シリアライズ済みデータからワールドを復元
   */
  deserialize(payload) {
    if (!payload || !Array.isArray(payload.blocks)) return false;
    this.clearAllBlocks();
    for (const entry of payload.blocks) {
      if (!Array.isArray(entry) || entry.length < 4) continue;
      const [x, y, z, id] = entry;
      if (Number.isInteger(x) && Number.isInteger(y) && Number.isInteger(z) && id >= 1 && id <= 9) {
        this.setBlock(x, y, z, id, { skipRebuild: true });
      }
    }
    this.rebuildAllMeshes();
    return true;
  }
}
