import * as THREE from 'three';
import { WORLD_CONFIG } from '../config/world.js';

/**
 * マイクラ風の一人称プレイヤーコントローラー
 * - WASD / 矢印キー移動
 * - Space ジャンプ / Space ダブルタップで飛行モード切替
 * - Shift スニーク（歩行時は端から落ちないエッジ防止付き！） / 飛行時は下降
 * - Ctrl または W ダブルタップでダッシュ
 * - AABB 軸分離衝突判定
 */
export class PlayerController {
  constructor(camera, world, domElement, sound) {
    this.camera = camera;
    this.world = world;
    this.domElement = domElement;
    this.sound = sound;

    this.cfg = WORLD_CONFIG.PLAYER;
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();

    this.yaw = 0;
    this.pitch = 0;
    this.sensitivity = 0.0022;

    this.isLocked = false;
    this.isPlaying = false;
    this.isFallbackMode = false;
    this.onGround = false;
    this.isFlying = false;
    this.isSprinting = false;
    this.isSneaking = false;

    this.keys = new Set();
    this.touchInput = {
      forward: 0,
      strafe: 0,
      sprint: false,
      jumpHeld: false,
      ascendHeld: false,
      descendHeld: false,
      sneakToggled: false,
    };
    this._lastSpaceTime = 0;
    this._lastWTime = 0;
    this._bobTimer = 0;
    this._currentEyeOffset = this.cfg.EYE_HEIGHT;

    this.onPlayStateChange = null;
    this.onFlyChange = null;
    this.onSneakChange = null;
    this.onFallbackActivated = null;

    this.camera.rotation.order = 'YXZ';
    this.respawn();
    this._bindEvents();
  }

  respawn() {
    const s = WORLD_CONFIG.SPAWN;
    this.pos.set(s.x, s.y, s.z);
    this.vel.set(0, 0, 0);
    this.yaw = s.yaw;
    this.pitch = s.pitch;
    this.isFlying = false;
    this.onGround = false;
    this.touchInput.sneakToggled = false;
    this._syncCamera(0);
    this.onFlyChange?.(false);
    this.onSneakChange?.(false);
  }

  setSensitivity(value) {
    this.sensitivity = value;
  }

  /** タッチパッド（十字キー／ジョイスティック）からの移動入力 */
  setTouchMove(strafe, forward, sprint = false) {
    this.touchInput.strafe = Math.max(-1, Math.min(1, strafe));
    this.touchInput.forward = Math.max(-1, Math.min(1, forward));
    this.touchInput.sprint = Boolean(sprint);
  }

  setTouchJump(held) {
    const wasHeld = this.touchInput.jumpHeld;
    this.touchInput.jumpHeld = Boolean(held);
    if (held && !wasHeld && this.isPlaying && !this.isFlying && this.onGround) {
      this.vel.y = this.cfg.JUMP_VELOCITY;
      this.onGround = false;
      this.sound?.playJump();
    }
  }

  setTouchFlyVertical(ascendHeld, descendHeld) {
    this.touchInput.ascendHeld = Boolean(ascendHeld);
    this.touchInput.descendHeld = Boolean(descendHeld);
  }

  toggleFlying() {
    this.isFlying = !this.isFlying;
    this.vel.y = 0;
    if (this.isFlying && this.touchInput.sneakToggled) {
      this.touchInput.sneakToggled = false;
      this.onSneakChange?.(false);
    }
    this.sound?.playToggleFly(this.isFlying);
    this.onFlyChange?.(this.isFlying);
    return this.isFlying;
  }

  toggleSneak() {
    if (this.isFlying) return false;
    this.touchInput.sneakToggled = !this.touchInput.sneakToggled;
    this.onSneakChange?.(this.touchInput.sneakToggled);
    return this.touchInput.sneakToggled;
  }

  clearTouchInputs() {
    this.touchInput.forward = 0;
    this.touchInput.strafe = 0;
    this.touchInput.sprint = false;
    this.touchInput.jumpHeld = false;
    this.touchInput.ascendHeld = false;
    this.touchInput.descendHeld = false;
  }

  /**
   * プレイ開始
   * - usePointerLock=false（iPad / タッチモード）ならポインターロックせず即プレイ開始
   * - usePointerLock=true（PC モード）なら Pointer Lock を試行し、制限時は自動でフォールバック
   */
  lock({ usePointerLock = false } = {}) {
    if (!usePointerLock) {
      this._setPlayState(true, true);
      return;
    }

    if (document.pointerLockElement === this.domElement) {
      this._setPlayState(true, false);
      return;
    }

    if (typeof this.domElement.requestPointerLock !== 'function') {
      this._enterFallbackMode();
      return;
    }

    try {
      const result = this.domElement.requestPointerLock();
      if (result && typeof result.then === 'function') {
        result.catch(() => {
          this._enterFallbackMode();
        });
      }
    } catch {
      this._enterFallbackMode();
    }
  }

  _enterFallbackMode() {
    if (this.isLocked) return;
    const wasFallback = this.isFallbackMode;
    this._setPlayState(true, true);
    if (!wasFallback) {
      this.onFallbackActivated?.();
    }
  }

  unlock() {
    if (document.pointerLockElement === this.domElement) {
      document.exitPointerLock?.();
    } else if (this.isPlaying) {
      this._setPlayState(false, false);
    }
  }

  _setPlayState(playing, fallback) {
    const changed = this.isPlaying !== playing || this.isFallbackMode !== fallback;
    this.isPlaying = playing;
    this.isFallbackMode = playing && fallback;
    if (!playing) {
      this.keys.clear();
      this.clearTouchInputs();
      this.isSprinting = false;
      this.isSneaking = false;
    }
    if (changed) {
      this.onPlayStateChange?.(this.isPlaying, this.isFallbackMode);
    }
  }

  rotateByPixels(dx, dy) {
    const clampedDx = Math.max(-250, Math.min(250, dx || 0));
    const clampedDy = Math.max(-250, Math.min(250, dy || 0));

    this.yaw -= clampedDx * this.sensitivity;
    this.pitch -= clampedDy * this.sensitivity;
    const limit = Math.PI / 2 - 0.015;
    this.pitch = Math.max(-limit, Math.min(limit, this.pitch));
  }

  _bindEvents() {
    document.addEventListener('pointerlockchange', () => {
      const locked = document.pointerLockElement === this.domElement;
      this.isLocked = locked;
      if (locked) {
        this._setPlayState(true, false);
      } else if (!this.isFallbackMode) {
        this._setPlayState(false, false);
      }
    });

    document.addEventListener('pointerlockerror', () => {
      if (!this.isLocked && !this.isPlaying) {
        this._enterFallbackMode();
      }
    });

    document.addEventListener('mousemove', (e) => {
      if (!this.isLocked) return;
      this.rotateByPixels(e.movementX, e.movementY);
    });

    window.addEventListener('keydown', (e) => {
      if (!this.isPlaying) return;

      if (e.code === 'Escape' && this.isFallbackMode) {
        this.unlock();
        return;
      }

      if (e.code === 'Space' && !e.repeat) {
        const now = performance.now();
        if (now - this._lastSpaceTime < 280) {
          this.isFlying = !this.isFlying;
          this.vel.y = 0;
          this._lastSpaceTime = 0;
          this.sound?.playToggleFly(this.isFlying);
          this.onFlyChange?.(this.isFlying);
        } else {
          this._lastSpaceTime = now;
          if (!this.isFlying && this.onGround) {
            this.vel.y = this.cfg.JUMP_VELOCITY;
            this.onGround = false;
            this.sound?.playJump();
          }
        }
      }

      if (e.code === 'KeyW' && !e.repeat) {
        const now = performance.now();
        if (now - this._lastWTime < 260) {
          this.isSprinting = true;
        }
        this._lastWTime = now;
      }

      if (
        ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)
      ) {
        e.preventDefault();
      }

      this.keys.add(e.code);
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if (e.code === 'KeyW') {
        this.isSprinting = false;
      }
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
      this.isSprinting = false;
      this.isSneaking = false;
    });
  }

  getEyePosition(out = new THREE.Vector3()) {
    return out.set(this.pos.x, this.pos.y + this._currentEyeOffset, this.pos.z);
  }

  getLookDirection(out = new THREE.Vector3()) {
    this.camera.getWorldDirection(out);
    return out;
  }

  /**
   * 指定ボクセル [bx, by, bz] がプレイヤーの当たり判定と重なるかチェック
   * （マイクラ同様、自分の体に重なるブロック設置を防ぐ）
   */
  intersectsVoxel(bx, by, bz) {
    const r = this.cfg.RADIUS - 0.02;
    const minX = this.pos.x - r;
    const maxX = this.pos.x + r;
    const minY = this.pos.y + 0.02;
    const maxY = this.pos.y + this.cfg.HEIGHT - 0.02;
    const minZ = this.pos.z - r;
    const maxZ = this.pos.z + r;

    return (
      maxX > bx &&
      minX < bx + 1 &&
      maxY > by &&
      minY < by + 1 &&
      maxZ > bz &&
      minZ < bz + 1
    );
  }

  _collidesAt(px, py, pz) {
    const r = this.cfg.RADIUS;
    const eps = 0.001;
    const minX = Math.floor(px - r + eps);
    const maxX = Math.floor(px + r - eps);
    const minY = Math.floor(py + eps);
    const maxY = Math.floor(py + this.cfg.HEIGHT - eps);
    const minZ = Math.floor(pz - r + eps);
    const maxZ = Math.floor(pz + r - eps);

    for (let y = minY; y <= maxY; y++) {
      for (let z = minZ; z <= maxZ; z++) {
        for (let x = minX; x <= maxX; x++) {
          if (this.world.isSolid(x, y, z)) {
            return true;
          }
        }
      }
    }
    return false;
  }

  _hasGroundSupportAt(px, py, pz) {
    const r = this.cfg.RADIUS;
    const eps = 0.001;
    const checkY = Math.floor(py - 0.08);
    const minX = Math.floor(px - r + eps);
    const maxX = Math.floor(px + r - eps);
    const minZ = Math.floor(pz - r + eps);
    const maxZ = Math.floor(pz + r - eps);

    for (let z = minZ; z <= maxZ; z++) {
      for (let x = minX; x <= maxX; x++) {
        if (this.world.isSolid(x, checkY, z)) {
          return true;
        }
      }
    }
    return false;
  }

  update(dt) {
    const clampedDt = Math.min(dt, 0.05);

    let forward = 0;
    let strafe = 0;
    if (this.isPlaying) {
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) forward += 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) forward -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) strafe += 1;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) strafe -= 1;

      forward += this.touchInput.forward;
      strafe += this.touchInput.strafe;
    }

    const shiftDown =
      this.isPlaying && (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'));
    const ctrlDown =
      this.isPlaying && (this.keys.has('ControlLeft') || this.keys.has('ControlRight'));

    this.isSneaking = !this.isFlying && (shiftDown || this.touchInput.sneakToggled);
    const sprinting =
      (this.isSprinting || ctrlDown || this.touchInput.sprint) && forward > 0.25 && !this.isSneaking;

    let speed = this.cfg.WALK_SPEED;
    if (this.isFlying) {
      speed = sprinting ? this.cfg.FLY_SPRINT_SPEED : this.cfg.FLY_SPEED;
    } else if (this.isSneaking) {
      speed = this.cfg.SNEAK_SPEED;
    } else if (sprinting) {
      speed = this.cfg.SPRINT_SPEED;
    }

    // カメラの Yaw から水平移動ベクトルを算出（Three.js 標準の前方 = -Z）
    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);
    const inputMag = Math.min(1, Math.hypot(forward, strafe));
    let moveX = -sinY * forward + cosY * strafe;
    let moveZ = -cosY * forward - sinY * strafe;
    const len = Math.hypot(moveX, moveZ);
    if (len > 0) {
      moveX = (moveX / len) * inputMag;
      moveZ = (moveZ / len) * inputMag;
    }

    // 水平速度をスムーズに反映
    const accel = this.isFlying ? 12 : this.onGround ? 18 : 6;
    const blend = Math.min(1, accel * clampedDt);
    this.vel.x += (moveX * speed - this.vel.x) * blend;
    this.vel.z += (moveZ * speed - this.vel.z) * blend;
    if (len === 0 && Math.hypot(this.vel.x, this.vel.z) < 0.02) {
      this.vel.x = 0;
      this.vel.z = 0;
    }

    // 垂直速度（飛行 or 重力）
    if (this.isFlying) {
      let vert = 0;
      if (this.isPlaying && (this.keys.has('Space') || this.touchInput.ascendHeld)) vert += 1;
      if (shiftDown || this.touchInput.descendHeld) vert -= 1;
      const targetVy = vert * speed * 0.82;
      this.vel.y += (targetVy - this.vel.y) * Math.min(1, 14 * clampedDt);
      if (vert === 0 && Math.abs(this.vel.y) < 0.02) this.vel.y = 0;
    } else {
      // Space またはジャンプボタン長押しでの連続ジャンプ（マイクラ仕様）
      if (this.isPlaying && (this.keys.has('Space') || this.touchInput.jumpHeld) && this.onGround) {
        this.vel.y = this.cfg.JUMP_VELOCITY;
        this.onGround = false;
        this.sound?.playJump();
      }
      this.vel.y = Math.max(-36, this.vel.y - this.cfg.GRAVITY * clampedDt);
    }

    // 軸分離で衝突解決（X -> Z -> Y）
    const dx = this.vel.x * clampedDt;
    if (dx !== 0) {
      const nextX = this.pos.x + dx;
      const blocked = this._collidesAt(nextX, this.pos.y, this.pos.z);
      const edgePrevent =
        this.isSneaking && this.onGround && !this._hasGroundSupportAt(nextX, this.pos.y, this.pos.z);
      if (!blocked && !edgePrevent) {
        this.pos.x = nextX;
      } else {
        this.vel.x = 0;
      }
    }

    const dz = this.vel.z * clampedDt;
    if (dz !== 0) {
      const nextZ = this.pos.z + dz;
      const blocked = this._collidesAt(this.pos.x, this.pos.y, nextZ);
      const edgePrevent =
        this.isSneaking && this.onGround && !this._hasGroundSupportAt(this.pos.x, this.pos.y, nextZ);
      if (!blocked && !edgePrevent) {
        this.pos.z = nextZ;
      } else {
        this.vel.z = 0;
      }
    }

    const dy = this.vel.y * clampedDt;
    this.onGround = false;
    if (dy !== 0) {
      // 高速落下でも薄い床をすり抜けないよう最大 0.4 ブロック刻みでサブステップ移動
      const steps = Math.max(1, Math.ceil(Math.abs(dy) / 0.4));
      const stepDy = dy / steps;
      for (let s = 0; s < steps; s++) {
        const nextY = this.pos.y + stepDy;
        if (!this._collidesAt(this.pos.x, nextY, this.pos.z)) {
          this.pos.y = nextY;
        } else {
          if (stepDy < 0) {
            // 接触したブロックの上面にきっちりスナップ
            this.pos.y = Math.floor(nextY + 0.001) + 1;
            this.onGround = true;
            if (this.isFlying) {
              // 飛行中に地面へ着地したら自動で歩行に戻す（マイクラ仕様）
              this.isFlying = false;
              this.onFlyChange?.(false);
            }
          } else {
            // 天井に頭をぶつけた
            this.pos.y = Math.floor(nextY + this.cfg.HEIGHT - 0.001) - this.cfg.HEIGHT - 0.001;
          }
          this.vel.y = 0;
          break;
        }
      }
    } else if (!this.isFlying && this._hasGroundSupportAt(this.pos.x, this.pos.y, this.pos.z)) {
      this.onGround = true;
    }

    // 浮島から大きく落ちたら自動でスタート地点へ安全復帰
    if (this.pos.y < -12) {
      this.respawn();
    }

    // スニーク時のスムーズな目線高さ変化
    const targetEye = this.isSneaking ? this.cfg.SNEAK_EYE_HEIGHT : this.cfg.EYE_HEIGHT;
    this._currentEyeOffset += (targetEye - this._currentEyeOffset) * Math.min(1, 14 * clampedDt);

    // 歩行ボビング計算
    const horizSpeed = Math.hypot(this.vel.x, this.vel.z);
    if (!this.isFlying && this.onGround && horizSpeed > 0.35) {
      this._bobTimer += clampedDt * horizSpeed * 2.1;
    } else {
      this._bobTimer = 0;
    }

    this._syncCamera(horizSpeed);
  }

  _syncCamera(horizSpeed) {
    const bobOffset =
      !this.isFlying && this.onGround && horizSpeed > 0.35
        ? Math.sin(this._bobTimer) * 0.032
        : 0;

    this.camera.position.set(
      this.pos.x,
      this.pos.y + this._currentEyeOffset + bobOffset,
      this.pos.z
    );
    this.camera.rotation.y = this.yaw;
    this.camera.rotation.x = this.pitch;
    this.camera.rotation.z = 0;
  }

  getMovementSpeedRatio() {
    return Math.min(1, Math.hypot(this.vel.x, this.vel.z) / this.cfg.WALK_SPEED);
  }
}
