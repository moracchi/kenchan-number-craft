import './style.css';
import * as THREE from 'three';
import { WORLD_CONFIG } from './config/world.js';
import { BLOCK_STYLES, getBlockDef } from './config/blocks.js';
import { VoxelWorld } from './engine/world.js';
import { PlayerController } from './engine/player.js';
import { raycastVoxel } from './engine/raycast.js';
import { SoundManager } from './engine/sound.js';
import { BlockParticleSystem } from './engine/particles.js';
import { FirstPersonHand } from './engine/hand.js';
import { GameHUD } from './ui/hud.js';
import { TouchControls } from './ui/touchControls.js';

class NumberblocksCraftGame {
  constructor() {
    this.canvas = document.getElementById('game-canvas');
    this.settings = this._loadSettings();
    this.selectedBlockId = 1;

    // レンダラー設定（色が鮮やかに映える sRGB 出力・iPad でも軽快な DPR 上限）
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.autoClear = false;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(
      72,
      window.innerWidth / window.innerHeight,
      0.08,
      200
    );

    this.sound = new SoundManager();
    this.sound.setMuted(!this.settings.soundEnabled);

    this.world = new VoxelWorld(this.scene, this.settings.style);
    this.particles = new BlockParticleSystem(this.scene);
    this.hand = new FirstPersonHand(window.innerWidth / window.innerHeight);
    this.player = new PlayerController(this.camera, this.world, this.canvas, this.sound);
    this.player.setSensitivity(0.0022 * this.settings.sensitivity);

    // PC Pointer Lock 時の長押し連続設置・破壊用
    this.mouseButtons = { left: false, right: false };
    this.actionCooldown = 0;
    this._saveTimer = null;

    // レイキャスト用の一時ベクトル
    this._eyePos = new THREE.Vector3();
    this._lookDir = new THREE.Vector3();
    this._screenRaycaster = new THREE.Raycaster();
    this._screenNdc = new THREE.Vector2();
    this.currentHit = null;
    this._touchAimPoint = null;

    this.hud = new GameHUD({
      onPlay: () => {
        this.sound.unlock();
        const usePointerLock = this.settings.moveStyle === 'pc';
        this.player.lock({ usePointerLock });
      },
      onOpenMenu: () => this.player.unlock(),
      onCycleStyle: () => this.cycleStyle(),
      onToggleFly: () => {
        this.sound.unlock();
        this.player.toggleFlying();
      },
      onSelectBlock: (id) => {
        this.sound.unlock();
        this.selectBlock(id, true);
      },
      onChangeStyle: (styleId) => this.setStyle(styleId, true),
      onChangeMoveStyle: (moveStyle) => this.setMoveStyle(moveStyle, true),
      onChangeInteractionMode: (mode) => this.setInteractionMode(mode, true),
      onBuildStaircase: () => {
        this.world.buildSampleStaircase();
        this._scheduleSave();
        this.hud.showToast('🌈 1〜9 階段を配置しました！');
      },
      onRespawn: () => {
        this.player.respawn();
        this.hud.showToast('🏠 スタート地点にもどりました');
      },
      onClearWorld: () => {
        this.world.clearAllBlocks();
        this._scheduleSave();
        this.hud.showToast('🧹 ブロックをぜんぶ消しました');
      },
      onToggleSound: (enabled) => {
        this.settings.soundEnabled = enabled;
        this.sound.setMuted(!enabled);
        if (enabled) this.sound.unlock();
        this._saveSettings();
      },
      onChangeSensitivity: (mult) => {
        this.settings.sensitivity = mult;
        this.player.setSensitivity(0.0022 * mult);
        this._saveSettings();
      },
      onExportWorld: () => this._exportWorldJson(),
      onImportWorld: (text) => this._importWorldJson(text),
    });

    this.touchControls = new TouchControls(this.canvas, this.player, {
      onUserGesture: () => this.sound.unlock(),
      onTouchAim: (x, y) => {
        this._touchAimPoint = { x, y };
      },
      onTouchAimClear: () => {
        this._touchAimPoint = null;
      },
      onPlaceAtScreen: (x, y) => this._tryPlaceBlock(this._raycastAtScreen(x, y)),
      onBreakAtScreen: (x, y) => this._tryBreakBlock(this._raycastAtScreen(x, y)),
      onPickAtScreen: (x, y) => this._tryPickBlock(this._raycastAtScreen(x, y)),
      canBreakAtScreen: (x, y) => {
        const hit = this._raycastAtScreen(x, y);
        return Boolean(hit && !this.world.isGround(hit.x, hit.y, hit.z));
      },
      onPlaceCenter: () => this._tryPlaceBlock(this._raycastCenter()),
      onBreakCenter: () => this._tryBreakBlock(this._raycastCenter()),
      onPickCenter: () => this._tryPickBlock(this._raycastCenter()),
    });

    this.player.onPlayStateChange = (playing) => {
      this.hud.setMenuVisible(!playing, this._shouldShowCrosshair());
      this.touchControls.setPlaying(playing);
      if (!playing) {
        this.mouseButtons.left = false;
        this.mouseButtons.right = false;
        this._touchAimPoint = null;
      }
    };

    this.player.onFlyChange = (isFlying) => {
      this.touchControls.setFlying(isFlying);
      this.hud.showToast(
        isFlying ? '🕊 飛行モード ON（うえ/したボタンで高さを変更）' : '🚶 飛行モード OFF',
        1800
      );
    };

    this.player.onSneakChange = (isSneaking) => {
      this.touchControls.setSneaking(isSneaking);
    };

    this.player.onFallbackActivated = () => {
      this.hud.showToast('👆 ドラッグで視点移動・タップで設置・長押しで破壊', 2600);
    };

    // セーブデータ読み込み（初回起動時は 1〜9 階段を自動配置）
    const loaded = this._loadWorldFromStorage();
    if (!loaded) {
      this.world.buildSampleStaircase();
    }

    // UI・タッチ設定・右手モデルを初期同期
    this._syncTouchConfig();
    this.hud.updateBlockPreviews(this.world.getAssets().previewsById);
    this.hud.setStyle(this.settings.style);
    this.hud.setControlSettings({
      moveStyle: this.settings.moveStyle,
      interactionMode: this.settings.interactionMode,
    });
    this.hud.setSoundEnabled(this.settings.soundEnabled);
    this.hud.setSensitivityMultiplier(this.settings.sensitivity);
    this.selectBlock(1, false);
    this.hud.setMenuVisible(true, this._shouldShowCrosshair());

    this._bindInputs();
    this._preventSafariGestures();
    this._lastFrameTime = performance.now();
    this._loop = this._loop.bind(this);
    requestAnimationFrame(this._loop);
  }

  _shouldShowCrosshair() {
    return this.settings.moveStyle === 'pc' || this.settings.interactionMode === 'crosshair';
  }

  _syncTouchConfig() {
    const touchEnabled = this.settings.moveStyle !== 'pc';
    const padStyle = this.settings.moveStyle === 'joystick' ? 'joystick' : 'dpad';
    this.touchControls.setConfig({
      enabled: touchEnabled,
      moveStyle: padStyle,
      interactionMode: this.settings.interactionMode,
    });
    this.hud.setCrosshairVisible(this._shouldShowCrosshair());
  }

  setMoveStyle(moveStyle, notify = false) {
    if (!['dpad', 'joystick', 'pc'].includes(moveStyle)) return;
    this.settings.moveStyle = moveStyle;
    this._saveSettings();
    this.hud.setControlSettings({
      moveStyle: this.settings.moveStyle,
      interactionMode: this.settings.interactionMode,
    });
    this._syncTouchConfig();

    if (notify) {
      const labels = {
        dpad: '十字キー（クラシック）',
        joystick: 'ジョイスティック',
        pc: 'PCマウス操作',
      };
      this.hud.showToast(`🎮 いどうを「${labels[moveStyle]}」にしました`);
    }
  }

  setInteractionMode(mode, notify = false) {
    if (!['touch', 'crosshair'].includes(mode)) return;
    this.settings.interactionMode = mode;
    this._saveSettings();
    this.hud.setControlSettings({
      moveStyle: this.settings.moveStyle,
      interactionMode: this.settings.interactionMode,
    });
    this._syncTouchConfig();

    if (notify) {
      const label =
        mode === 'touch' ? 'タップでおく・長押しでこわす' : '中央照準＋おく/こわすボタン';
      this.hud.showToast(`🧱 そうさを「${label}」にしました`);
    }
  }

  selectBlock(blockId, playSound = false) {
    if (blockId < 1 || blockId > 9) return;
    const changed = this.selectedBlockId !== blockId;
    this.selectedBlockId = blockId;
    this.hud.setSelectedBlock(blockId);

    const mat = this.world.getAssets().materialsById.get(blockId);
    this.hand.setMaterial(mat, changed);

    if (playSound && changed) {
      this.sound.playSelect(blockId);
    }
  }

  setStyle(styleId, notify = false) {
    if (!BLOCK_STYLES.some((s) => s.id === styleId)) return;
    this.settings.style = styleId;
    this._saveSettings();

    const assets = this.world.setStyle(styleId);
    this.hud.updateBlockPreviews(assets.previewsById);
    this.hud.setStyle(styleId);
    this.hand.setMaterial(assets.materialsById.get(this.selectedBlockId), false);

    if (notify) {
      const def = BLOCK_STYLES.find((s) => s.id === styleId);
      this.hud.showToast(`✨ みためを「${def.label}」に切り替えました`);
    }
  }

  cycleStyle() {
    const idx = BLOCK_STYLES.findIndex((s) => s.id === this.settings.style);
    const next = BLOCK_STYLES[(idx + 1) % BLOCK_STYLES.length];
    this.setStyle(next.id, true);
  }

  _preventSafariGestures() {
    // iPadOS Safari のピンチズームや誤スクロールを防止
    ['gesturestart', 'gesturechange', 'gestureend'].forEach((evt) => {
      window.addEventListener(evt, (e) => e.preventDefault(), { passive: false });
    });
  }

  _bindInputs() {
    window.addEventListener('resize', () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.hand.setAspect(w / h);
      this.renderer.setSize(w, h);
    });

    // 右クリック／長押しコンテキストメニューを抑止
    window.addEventListener('contextmenu', (e) => {
      if (this.player.isPlaying || e.target === this.canvas) {
        e.preventDefault();
      }
    });

    // PC Pointer Lock モード時のマウスクリック（タッチ＆フォールバック時は TouchControls が処理）
    this.canvas.addEventListener('mousedown', (e) => {
      if (!this.player.isPlaying) {
        this.sound.unlock();
        this.player.lock({ usePointerLock: this.settings.moveStyle === 'pc' });
        return;
      }
      if (!this.player.isLocked) return;

      if (e.button === 0) {
        this.mouseButtons.left = true;
        this._tryBreakBlock(this._raycastCenter());
        this.actionCooldown = WORLD_CONFIG.PLAYER.ACTION_COOLDOWN;
      } else if (e.button === 2) {
        this.mouseButtons.right = true;
        this._tryPlaceBlock(this._raycastCenter());
        this.actionCooldown = WORLD_CONFIG.PLAYER.ACTION_COOLDOWN;
      } else if (e.button === 1) {
        e.preventDefault();
        this._tryPickBlock(this._raycastCenter());
      }
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouseButtons.left = false;
      if (e.button === 2) this.mouseButtons.right = false;
    });

    // ホイール上下で 1〜9 スロット切り替え
    window.addEventListener(
      'wheel',
      (e) => {
        if (!this.player.isPlaying) return;
        e.preventDefault();
        const dir = e.deltaY > 0 ? 1 : -1;
        const next = ((this.selectedBlockId - 1 + dir + 9) % 9) + 1;
        this.selectBlock(next, true);
      },
      { passive: false }
    );

    // キーボードショートカット（外付けキーボード / PC でも完全動作）
    window.addEventListener('keydown', (e) => {
      if (!this.player.isPlaying) return;

      if (e.code.startsWith('Digit')) {
        const num = Number(e.code.slice(5));
        if (num >= 1 && num <= 9) {
          this.selectBlock(num, true);
        }
      } else if (e.code.startsWith('Numpad')) {
        const num = Number(e.code.slice(6));
        if (num >= 1 && num <= 9) {
          this.selectBlock(num, true);
        }
      } else if (e.code === 'KeyT' && !e.repeat) {
        this.cycleStyle();
      } else if (e.code === 'KeyQ' && !e.repeat) {
        this._tryPickBlock(this._raycastCenter());
      } else if (e.code === 'KeyH' && !e.repeat) {
        this.hud.toggleGuide();
      } else if (e.code === 'KeyF' && !e.repeat) {
        this.player.toggleFlying();
      }
    });
  }

  _raycastCenter() {
    this.player.getEyePosition(this._eyePos);
    this.player.getLookDirection(this._lookDir);
    return raycastVoxel(
      this._eyePos,
      this._lookDir,
      WORLD_CONFIG.PLAYER.REACH_DISTANCE,
      (x, y, z) => this.world.isSolid(x, y, z)
    );
  }

  /**
   * iPad の画面タップ座標 (clientX, clientY) に向かって 3D-DDA ボクセルレイキャストを実行
   */
  _raycastAtScreen(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    this._screenNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this._screenNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.camera.updateMatrixWorld();
    this._screenRaycaster.setFromCamera(this._screenNdc, this.camera);

    const ray = this._screenRaycaster.ray;
    return raycastVoxel(
      ray.origin,
      ray.direction,
      WORLD_CONFIG.PLAYER.REACH_DISTANCE,
      (x, y, z) => this.world.isSolid(x, y, z)
    );
  }

  _updateTargetHighlight() {
    if (!this.player.isPlaying) {
      this.world.setTargetHighlight(null);
      return;
    }

    if (this._shouldShowCrosshair()) {
      this.currentHit = this._raycastCenter();
      this.world.setTargetHighlight(this.currentHit);
    } else if (this._touchAimPoint) {
      this.currentHit = this._raycastAtScreen(this._touchAimPoint.x, this._touchAimPoint.y);
      this.world.setTargetHighlight(this.currentHit);
    } else {
      this.currentHit = null;
      this.world.setTargetHighlight(null);
    }
  }

  _tryPlaceBlock(hit) {
    if (!hit) return;

    const tx = hit.x + hit.nx;
    const ty = hit.y + hit.ny;
    const tz = hit.z + hit.nz;

    if (!this.world.isInsideBuildBounds(tx, ty, tz)) {
      if (ty > this.world.maxY) {
        this.hud.showToast(`⬆ これ以上高く積めません（最大 ${this.world.maxY} マス）`, 1400);
      } else {
        this.hud.showToast('📏 ここは 30×30 のエリア外です', 1400);
      }
      return;
    }

    if (this.world.isSolid(tx, ty, tz)) return;
    if (this.player.intersectsVoxel(tx, ty, tz)) return;

    const placed = this.world.setBlock(tx, ty, tz, this.selectedBlockId);
    if (placed) {
      this.hand.triggerSwing();
      this.sound.playPlace(this.selectedBlockId);
      this.particles.spawnBurst(tx, ty, tz, this.selectedBlockId, 'place');
      this._scheduleSave();
    }
  }

  _tryBreakBlock(hit) {
    if (!hit) return;

    if (this.world.isGround(hit.x, hit.y, hit.z)) {
      // 草原の土台は壊さない（穴に落ちる事故防止）
      this.hand.triggerSwing();
      return;
    }

    const removedId = this.world.removeBlock(hit.x, hit.y, hit.z);
    if (removedId >= 1 && removedId <= 9) {
      this.hand.triggerSwing();
      this.sound.playBreak(removedId);
      this.particles.spawnBurst(hit.x, hit.y, hit.z, removedId, 'break');
      this._scheduleSave();
    }
  }

  _tryPickBlock(hit) {
    if (!hit) return;
    const blockId = this.world.getBlock(hit.x, hit.y, hit.z);
    if (blockId >= 1 && blockId <= 9) {
      this.selectBlock(blockId, true);
      const def = getBlockDef(blockId);
      this.hud.showToast(`🎨 ${def.number} — ${def.name} をえらびました`, 1200);
    }
  }

  _scheduleSave() {
    this.hud.setSaveStatus('💾 保存中...');
    if (this._saveTimer) clearTimeout(this._saveTimer);
    this._saveTimer = setTimeout(() => {
      try {
        const data = this.world.serialize();
        localStorage.setItem(WORLD_CONFIG.STORAGE_KEY, JSON.stringify(data));
        this.hud.setSaveStatus(`💾 自動保存しました（${this.world.placedCount} ブロック）`);
      } catch {
        this.hud.setSaveStatus('⚠️ ブラウザへの保存に失敗しました');
      }
    }, 300);
  }

  _loadWorldFromStorage() {
    try {
      const raw = localStorage.getItem(WORLD_CONFIG.STORAGE_KEY);
      if (!raw) return false;
      const parsed = JSON.parse(raw);
      const ok = this.world.deserialize(parsed);
      if (ok) {
        this.hud.setSaveStatus(`💾 前回のつづきを読み込みました（${this.world.placedCount} ブロック）`);
      }
      return ok;
    } catch {
      return false;
    }
  }

  _exportWorldJson() {
    const payload = this.world.serialize();
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kenchan-numbercraft-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    this.hud.showToast('📥 ワールドデータを書き出しました');
  }

  _importWorldJson(text) {
    try {
      const parsed = JSON.parse(text);
      if (!this.world.deserialize(parsed)) {
        throw new Error('Invalid world file');
      }
      this._scheduleSave();
      this.hud.showToast(`📂 ワールドを読み込みました（${this.world.placedCount} ブロック）`);
    } catch {
      this.hud.showToast('⚠️ 読み込めないファイル形式でした');
    }
  }

  _loadSettings() {
    const defaults = {
      style: 'classic',
      moveStyle: 'dpad', // iPad マイクラのクラシック十字キーをデフォルトに
      interactionMode: 'touch', // タップで設置・長押しで破壊（iPad マイクラ定番）
      soundEnabled: true,
      sensitivity: 1.0,
    };
    try {
      const raw = localStorage.getItem(WORLD_CONFIG.SETTINGS_KEY);
      if (!raw) return defaults;
      return { ...defaults, ...JSON.parse(raw) };
    } catch {
      return defaults;
    }
  }

  _saveSettings() {
    try {
      localStorage.setItem(WORLD_CONFIG.SETTINGS_KEY, JSON.stringify(this.settings));
    } catch {
      // ignore storage errors
    }
  }

  _loop(now) {
    requestAnimationFrame(this._loop);
    const dt = Math.min(0.05, (now - this._lastFrameTime) / 1000);
    this._lastFrameTime = now;

    this.player.update(dt);
    this.world.updateEnvironment(dt);
    this.particles.update(dt);
    this.touchControls.update(dt);
    this._updateTargetHighlight();

    // PC Pointer Lock 時の長押し連続設置・破壊
    if (this.player.isLocked && (this.mouseButtons.left || this.mouseButtons.right)) {
      this.actionCooldown -= dt;
      if (this.actionCooldown <= 0) {
        if (this.mouseButtons.right) {
          this._tryPlaceBlock(this._raycastCenter());
        } else if (this.mouseButtons.left) {
          this._tryBreakBlock(this._raycastCenter());
        }
        this.actionCooldown = WORLD_CONFIG.PLAYER.ACTION_COOLDOWN;
      }
    }

    this.hand.update(dt, this.player.getMovementSpeedRatio(), this.player.isFlying);

    // ワールド本体 → 右手オーバーレイの順でレンダリング
    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);
    this.hand.render(this.renderer);

    this.hud.updateStatus({
      x: this.player.pos.x,
      y: this.player.pos.y,
      z: this.player.pos.z,
      placedCount: this.world.placedCount,
      isFlying: this.player.isFlying,
      isSneaking: this.player.isSneaking,
    });
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.__nbCraftGame = new NumberblocksCraftGame();
});
