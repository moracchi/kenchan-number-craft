import * as THREE from 'three';
import { getBlockDef } from '../config/blocks.js';

/**
 * ブロックの設置・破壊時に飛び散るマイクラ風キューブパーティクル
 */
export class BlockParticleSystem {
  constructor(scene) {
    this.scene = scene;
    this.particles = [];
    this.geometry = new THREE.BoxGeometry(0.14, 0.14, 0.14);
    this.materialCache = new Map();
  }

  _getMaterial(colorHex) {
    let mat = this.materialCache.get(colorHex);
    if (!mat) {
      mat = new THREE.MeshLambertMaterial({ color: colorHex });
      this.materialCache.set(colorHex, mat);
    }
    return mat;
  }

  _pickParticleColor(blockId) {
    const def = getBlockDef(blockId);
    if (!def) return '#FFFFFF';
    if (def.palette && def.palette.length > 0) {
      return def.palette[Math.floor(Math.random() * def.palette.length)];
    }
    return def.color;
  }

  spawnBurst(x, y, z, blockId, mode = 'break') {
    const count = mode === 'break' ? 14 : 6;
    const speedScale = mode === 'break' ? 3.8 : 2.1;

    for (let i = 0; i < count; i++) {
      const color = this._pickParticleColor(blockId);
      const mesh = new THREE.Mesh(this.geometry, this._getMaterial(color));

      mesh.position.set(
        x + 0.5 + (Math.random() - 0.5) * 0.7,
        y + 0.5 + (Math.random() - 0.5) * 0.7,
        z + 0.5 + (Math.random() - 0.5) * 0.7
      );

      const scale = 0.65 + Math.random() * 0.7;
      mesh.scale.setScalar(scale);

      const vx = (Math.random() - 0.5) * speedScale;
      const vy = (0.4 + Math.random() * 0.85) * speedScale;
      const vz = (Math.random() - 0.5) * speedScale;

      this.scene.add(mesh);
      this.particles.push({
        mesh,
        vx,
        vy,
        vz,
        rotSpeed: (Math.random() - 0.5) * 10,
        age: 0,
        maxAge: 0.38 + Math.random() * 0.25,
        initialScale: scale,
      });
    }
  }

  update(dt) {
    const clampedDt = Math.min(dt, 0.05);
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += clampedDt;
      if (p.age >= p.maxAge) {
        this.scene.remove(p.mesh);
        this.particles.splice(i, 1);
        continue;
      }

      p.vy -= 18 * clampedDt;
      p.mesh.position.x += p.vx * clampedDt;
      p.mesh.position.y += p.vy * clampedDt;
      p.mesh.position.z += p.vz * clampedDt;
      p.mesh.rotation.x += p.rotSpeed * clampedDt;
      p.mesh.rotation.y += p.rotSpeed * clampedDt;

      const remain = 1 - p.age / p.maxAge;
      p.mesh.scale.setScalar(p.initialScale * Math.max(0.01, remain));
    }
  }
}
