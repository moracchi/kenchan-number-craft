/**
 * マイクラ iPad (Bedrock) 風のマルチタッチ操作コントローラー
 *
 * - 左手: クラシック十字キー（指スライド斜め移動＋中央しゃがみトグル）または バーチャルジョイスティック
 * - 右手: ジャンプ（2回タップで飛行ON/OFF）、飛行時は 上昇/おりる/下降 ボタンに変化
 * - ボタン操作モード時: おく / こわす 専用ボタンを表示
 * - 画面タッチ: 指1本ドラッグで視点回転、タップでブロック設置、長押しで白い破壊リング満了→破壊
 */
export class TouchControls {
  constructor(canvas, player, callbacks) {
    this.canvas = canvas;
    this.player = player;
    this.callbacks = callbacks;

    this.root = document.getElementById('touch-controls');
    this.dpadEl = document.getElementById('touch-dpad');
    this.joystickEl = document.getElementById('touch-joystick');
    this.joystickKnob = document.getElementById('joystick-knob');

    this.walkActionsEl = document.getElementById('touch-actions-walk');
    this.flyActionsEl = document.getElementById('touch-actions-fly');
    this.btnJump = document.getElementById('btn-touch-jump');
    this.btnSneakSide = document.getElementById('btn-touch-sneak-side');
    this.btnFlyUp = document.getElementById('btn-fly-up');
    this.btnFlyDown = document.getElementById('btn-fly-down');
    this.btnFlyLand = document.getElementById('btn-fly-land');

    this.crosshairActionsEl = document.getElementById('touch-crosshair-actions');
    this.btnActionPlace = document.getElementById('btn-touch-place');
    this.btnActionBreak = document.getElementById('btn-touch-break');

    this.breakRingEl = document.getElementById('break-ring');
    this.breakRingCircle = document.getElementById('break-ring-progress');
    this._ringCircumference = 2 * Math.PI * 26;

    // 設定
    this.enabled = true;
    this.moveStyle = 'dpad'; // 'dpad' | 'joystick'
    this.interactionMode = 'touch'; // 'touch' (タップ設置・長押し破壊) | 'crosshair' (中央照準＋ボタン)

    // マルチタッチ追跡 ID
    this._movePointerId = null;
    this._dpadLastForwardTap = 0;
    this._dpadSprinting = false;
    this._joyOrigin = { x: 0, y: 0 };

    this._jumpPointerId = null;
    this._lastJumpTapTime = 0;
    this._flyUpPointerId = null;
    this._flyDownPointerId = null;
    this._lastFlyUpTapTime = 0;

    this._actionHold = { place: false, break: false, cooldown: 0 };

    // キャンバス上の視点・タップ設置・長押し破壊追跡
    this._look = {
      pointerId: null,
      pointerType: 'touch',
      startX: 0,
      startY: 0,
      lastX: 0,
      lastY: 0,
      downTime: 0,
      isDragging: false,
      holdTime: 0,
      didBreak: false,
    };

    this._initBreakRing();
    this._bindDpad();
    this._bindJoystick();
    this._bindRightButtons();
    this._bindCanvasTouch();
    this._applyLayout();
  }

  _initBreakRing() {
    if (this.breakRingCircle) {
      this.breakRingCircle.style.strokeDasharray = String(this._ringCircumference);
      this.breakRingCircle.style.strokeDashoffset = String(this._ringCircumference);
    }
  }

  setConfig({ enabled, moveStyle, interactionMode }) {
    if (typeof enabled === 'boolean') this.enabled = enabled;
    if (moveStyle) this.moveStyle = moveStyle;
    if (interactionMode) this.interactionMode = interactionMode;
    this._resetAllActiveTouches();
    this._applyLayout();
  }

  setPlaying(isPlaying) {
    this.root.classList.toggle('hidden', !isPlaying || !this.enabled);
    if (!isPlaying) {
      this._resetAllActiveTouches();
    }
  }

  setFlying(isFlying) {
    this.walkActionsEl.classList.toggle('hidden', isFlying);
    this.flyActionsEl.classList.toggle('hidden', !isFlying);
    this.player.setTouchJump(false);
    this.player.setTouchFlyVertical(false, false);
    this._jumpPointerId = null;
    this._flyUpPointerId = null;
    this._flyDownPointerId = null;
  }

  setSneaking(isSneaking) {
    const centerBtn = this.dpadEl.querySelector('[data-dpad="sneak"]');
    if (centerBtn) centerBtn.classList.toggle('active', isSneaking);
    if (this.btnSneakSide) this.btnSneakSide.classList.toggle('active', isSneaking);
  }

  _applyLayout() {
    const useDpad = this.moveStyle === 'dpad';
    this.dpadEl.classList.toggle('hidden', !useDpad);
    this.joystickEl.classList.toggle('hidden', useDpad);

    // ジョイスティック時はしゃがみボタンを右側に出す
    this.btnSneakSide.classList.toggle('hidden', useDpad);

    // ボタン操作（クロスヘア）モード時は おく/こわす ボタンを表示
    this.crosshairActionsEl.classList.toggle('hidden', this.interactionMode !== 'crosshair');
    this.root.classList.toggle('hidden', !this.player.isPlaying || !this.enabled);
  }

  _resetAllActiveTouches() {
    this._movePointerId = null;
    this._dpadSprinting = false;
    this._jumpPointerId = null;
    this._flyUpPointerId = null;
    this._flyDownPointerId = null;
    this._look.pointerId = null;
    this._actionHold.place = false;
    this._actionHold.break = false;

    this.player.clearTouchInputs();
    this._clearDpadHighlights();
    this._resetJoystickVisual();
    this._hideBreakRing();
    this.btnJump?.classList.remove('pressed');
    this.btnFlyUp?.classList.remove('pressed');
    this.btnFlyDown?.classList.remove('pressed');
  }

  // ===== クラシック十字キー（スライド斜め移動対応） =====
  _bindDpad() {
    const sneakBtn = this.dpadEl.querySelector('[data-dpad="sneak"]');
    if (sneakBtn) {
      sneakBtn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.callbacks.onUserGesture?.();
        const on = this.player.toggleSneak();
        this.setSneaking(on);
      });
    }

    const updateFromPoint = (clientX, clientY, isInitialDown = false) => {
      const rect = this.dpadEl.getBoundingClientRect();
      const nx = ((clientX - rect.left) / rect.width) * 2 - 1; // -1..+1
      const ny = ((clientY - rect.top) / rect.height) * 2 - 1; // -1 (上)..+1 (下)

      // 中央セルのしゃがみ領域
      if (Math.abs(nx) < 0.32 && Math.abs(ny) < 0.32) {
        this._clearDpadHighlights();
        this.player.setTouchMove(0, 0, false);
        return;
      }

      let forward = 0;
      let strafe = 0;
      if (ny < -0.25) forward = 1;
      else if (ny > 0.25) forward = -1;

      if (nx < -0.25) strafe = -1;
      else if (nx > 0.25) strafe = 1;

      // 前進のダブルタップでダッシュ（マイクラ仕様）
      if (isInitialDown && forward > 0 && strafe === 0) {
        const now = performance.now();
        if (now - this._dpadLastForwardTap < 320) {
          this._dpadSprinting = true;
        }
        this._dpadLastForwardTap = now;
      }
      if (forward <= 0) {
        this._dpadSprinting = false;
      }

      this.player.setTouchMove(strafe, forward, this._dpadSprinting);
      this._highlightDpad(strafe, forward);
    };

    this.dpadEl.addEventListener('pointerdown', (e) => {
      if (e.target.closest('[data-dpad="sneak"]')) return;
      e.preventDefault();
      e.stopPropagation();
      this.callbacks.onUserGesture?.();
      this._movePointerId = e.pointerId;
      this.dpadEl.setPointerCapture?.(e.pointerId);
      updateFromPoint(e.clientX, e.clientY, true);
    });

    this.dpadEl.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this._movePointerId) return;
      e.preventDefault();
      updateFromPoint(e.clientX, e.clientY, false);
    });

    const endMove = (e) => {
      if (e.pointerId !== this._movePointerId) return;
      this._movePointerId = null;
      this._dpadSprinting = false;
      this.player.setTouchMove(0, 0, false);
      this._clearDpadHighlights();
    };
    this.dpadEl.addEventListener('pointerup', endMove);
    this.dpadEl.addEventListener('pointercancel', endMove);
  }

  _highlightDpad(strafe, forward) {
    this._clearDpadHighlights();
    if (forward > 0 && strafe === 0) this.dpadEl.querySelector('[data-dpad="up"]')?.classList.add('pressed');
    if (forward < 0 && strafe === 0) this.dpadEl.querySelector('[data-dpad="down"]')?.classList.add('pressed');
    if (strafe < 0 && forward === 0) this.dpadEl.querySelector('[data-dpad="left"]')?.classList.add('pressed');
    if (strafe > 0 && forward === 0) this.dpadEl.querySelector('[data-dpad="right"]')?.classList.add('pressed');
    if (forward > 0 && strafe < 0) {
      this.dpadEl.querySelector('[data-dpad="up-left"]')?.classList.add('pressed');
      this.dpadEl.querySelector('[data-dpad="up"]')?.classList.add('pressed');
      this.dpadEl.querySelector('[data-dpad="left"]')?.classList.add('pressed');
    }
    if (forward > 0 && strafe > 0) {
      this.dpadEl.querySelector('[data-dpad="up-right"]')?.classList.add('pressed');
      this.dpadEl.querySelector('[data-dpad="up"]')?.classList.add('pressed');
      this.dpadEl.querySelector('[data-dpad="right"]')?.classList.add('pressed');
    }
    if (forward < 0 && strafe < 0) {
      this.dpadEl.querySelector('[data-dpad="down"]')?.classList.add('pressed');
      this.dpadEl.querySelector('[data-dpad="left"]')?.classList.add('pressed');
    }
    if (forward < 0 && strafe > 0) {
      this.dpadEl.querySelector('[data-dpad="down"]')?.classList.add('pressed');
      this.dpadEl.querySelector('[data-dpad="right"]')?.classList.add('pressed');
    }
  }

  _clearDpadHighlights() {
    this.dpadEl.querySelectorAll('.dpad-btn.pressed').forEach((el) => el.classList.remove('pressed'));
  }

  // ===== バーチャルジョイスティック =====
  _bindJoystick() {
    const updateStick = (clientX, clientY) => {
      const rect = this.joystickEl.getBoundingClientRect();
      const maxRadius = rect.width * 0.38;
      const dx = clientX - this._joyOrigin.x;
      const dy = clientY - this._joyOrigin.y;
      const dist = Math.hypot(dx, dy);
      const clamped = Math.min(dist, maxRadius);
      const angle = Math.atan2(dy, dx);
      const kx = Math.cos(angle) * clamped;
      const ky = Math.sin(angle) * clamped;

      this.joystickKnob.style.transform = `translate(${kx}px, ${ky}px)`;

      const normX = kx / maxRadius;
      const normY = -ky / maxRadius; // 上が前進 (+1)
      const mag = Math.hypot(normX, normY);
      if (mag < 0.14) {
        this.player.setTouchMove(0, 0, false);
        return;
      }
      // 外周まで前方に倒すと自動ダッシュ（現行マイクラ iPad 仕様）
      const sprint = normY > 0.78 && mag > 0.88;
      this.joystickEl.classList.toggle('sprinting', sprint);
      this.player.setTouchMove(normX, normY, sprint);
    };

    this.joystickEl.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.callbacks.onUserGesture?.();
      const rect = this.joystickEl.getBoundingClientRect();
      this._joyOrigin = {
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2,
      };
      this._movePointerId = e.pointerId;
      this.joystickEl.setPointerCapture?.(e.pointerId);
      this.joystickEl.classList.add('active');
      updateStick(e.clientX, e.clientY);
    });

    this.joystickEl.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this._movePointerId) return;
      e.preventDefault();
      updateStick(e.clientX, e.clientY);
    });

    const endStick = (e) => {
      if (e.pointerId !== this._movePointerId) return;
      this._movePointerId = null;
      this.player.setTouchMove(0, 0, false);
      this._resetJoystickVisual();
    };
    this.joystickEl.addEventListener('pointerup', endStick);
    this.joystickEl.addEventListener('pointercancel', endStick);
  }

  _resetJoystickVisual() {
    this.joystickEl.classList.remove('active', 'sprinting');
    this.joystickKnob.style.transform = 'translate(0px, 0px)';
  }

  // ===== 右側ボタン（ジャンプ・飛行上昇/下降・しゃがみ・おく/こわす） =====
  _bindRightButtons() {
    // ジャンプ（ダブルタップで飛行ON！）
    this.btnJump.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.callbacks.onUserGesture?.();
      this._jumpPointerId = e.pointerId;
      this.btnJump.setPointerCapture?.(e.pointerId);
      this.btnJump.classList.add('pressed');

      const now = performance.now();
      if (now - this._lastJumpTapTime < 320) {
        this._lastJumpTapTime = 0;
        this.player.toggleFlying();
        return;
      }
      this._lastJumpTapTime = now;
      this.player.setTouchJump(true);
    });

    const endJump = (e) => {
      if (e.pointerId !== this._jumpPointerId) return;
      this._jumpPointerId = null;
      this.btnJump.classList.remove('pressed');
      this.player.setTouchJump(false);
    };
    this.btnJump.addEventListener('pointerup', endJump);
    this.btnJump.addEventListener('pointercancel', endJump);

    // サイドしゃがみボタン（ジョイスティックモード用）
    this.btnSneakSide.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.callbacks.onUserGesture?.();
      const on = this.player.toggleSneak();
      this.setSneaking(on);
    });

    // 飛行中: 上昇（ダブルタップでも飛行解除可能）
    this.btnFlyUp.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.callbacks.onUserGesture?.();
      this._flyUpPointerId = e.pointerId;
      this.btnFlyUp.setPointerCapture?.(e.pointerId);
      this.btnFlyUp.classList.add('pressed');

      const now = performance.now();
      if (now - this._lastFlyUpTapTime < 300) {
        this._lastFlyUpTapTime = 0;
        this.player.toggleFlying();
        return;
      }
      this._lastFlyUpTapTime = now;
      this.player.setTouchFlyVertical(true, this._flyDownPointerId !== null);
    });

    const endFlyUp = (e) => {
      if (e.pointerId !== this._flyUpPointerId) return;
      this._flyUpPointerId = null;
      this.btnFlyUp.classList.remove('pressed');
      this.player.setTouchFlyVertical(false, this._flyDownPointerId !== null);
    };
    this.btnFlyUp.addEventListener('pointerup', endFlyUp);
    this.btnFlyUp.addEventListener('pointercancel', endFlyUp);

    // 飛行中: 下降
    this.btnFlyDown.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.callbacks.onUserGesture?.();
      this._flyDownPointerId = e.pointerId;
      this.btnFlyDown.setPointerCapture?.(e.pointerId);
      this.btnFlyDown.classList.add('pressed');
      this.player.setTouchFlyVertical(this._flyUpPointerId !== null, true);
    });

    const endFlyDown = (e) => {
      if (e.pointerId !== this._flyDownPointerId) return;
      this._flyDownPointerId = null;
      this.btnFlyDown.classList.remove('pressed');
      this.player.setTouchFlyVertical(this._flyUpPointerId !== null, false);
    };
    this.btnFlyDown.addEventListener('pointerup', endFlyDown);
    this.btnFlyDown.addEventListener('pointercancel', endFlyDown);

    // 飛行中: 着地（飛行OFF）
    this.btnFlyLand.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.callbacks.onUserGesture?.();
      if (this.player.isFlying) {
        this.player.toggleFlying();
      }
    });

    // ボタン操作（クロスヘア）モード用の「おく」「こわす」
    this.btnActionPlace.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.callbacks.onUserGesture?.();
      this.btnActionPlace.classList.add('pressed');
      this._actionHold.place = true;
      this._actionHold.cooldown = 0.22;
      this.callbacks.onPlaceCenter?.();
    });
    const endPlace = () => {
      this._actionHold.place = false;
      this.btnActionPlace.classList.remove('pressed');
    };
    this.btnActionPlace.addEventListener('pointerup', endPlace);
    this.btnActionPlace.addEventListener('pointercancel', endPlace);
    this.btnActionPlace.addEventListener('pointerleave', endPlace);

    this.btnActionBreak.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.callbacks.onUserGesture?.();
      this.btnActionBreak.classList.add('pressed');
      this._actionHold.break = true;
      this._actionHold.cooldown = 0.24;
      this.callbacks.onBreakCenter?.();
    });
    const endBreak = () => {
      this._actionHold.break = false;
      this.btnActionBreak.classList.remove('pressed');
    };
    this.btnActionBreak.addEventListener('pointerup', endBreak);
    this.btnActionBreak.addEventListener('pointercancel', endBreak);
    this.btnActionBreak.addEventListener('pointerleave', endBreak);
  }

  // ===== 画面キャンバスでのタッチ視点・タップ設置・長押し破壊 =====
  _bindCanvasTouch() {
    this.canvas.addEventListener('pointerdown', (e) => {
      if (!this.player.isPlaying) return;
      // 本物の Pointer Lock（PC FPS モード）時は main.js のマウス処理に任せる
      if (this.player.isLocked) return;

      // PC マウスの右クリック・中クリックは即時設置／スポイト
      if (e.pointerType === 'mouse' && e.button === 2) {
        e.preventDefault();
        this.callbacks.onUserGesture?.();
        if (this.interactionMode === 'touch') {
          this.callbacks.onPlaceAtScreen?.(e.clientX, e.clientY);
        } else {
          this.callbacks.onPlaceCenter?.();
        }
        return;
      }
      if (e.pointerType === 'mouse' && e.button === 1) {
        e.preventDefault();
        if (this.interactionMode === 'touch') {
          this.callbacks.onPickAtScreen?.(e.clientX, e.clientY);
        } else {
          this.callbacks.onPickCenter?.();
        }
        return;
      }
      if (e.pointerType === 'mouse' && e.button !== 0) return;

      // 既に視点操作中の指があれば2本目は無視
      if (this._look.pointerId !== null) return;

      e.preventDefault();
      this.callbacks.onUserGesture?.();
      this.canvas.setPointerCapture?.(e.pointerId);

      this._look = {
        pointerId: e.pointerId,
        pointerType: e.pointerType,
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastY: e.clientY,
        downTime: performance.now(),
        isDragging: false,
        holdTime: 0,
        didBreak: false,
      };

      if (this.interactionMode === 'touch') {
        this.callbacks.onTouchAim?.(e.clientX, e.clientY);
      }
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this._look.pointerId) return;
      e.preventDefault();

      const dx = e.clientX - this._look.lastX;
      const dy = e.clientY - this._look.lastY;
      this._look.lastX = e.clientX;
      this._look.lastY = e.clientY;

      const movedDist = Math.hypot(e.clientX - this._look.startX, e.clientY - this._look.startY);
      const dragThreshold = this._look.pointerType === 'mouse' ? 6 : 14;

      if (!this._look.isDragging && movedDist > dragThreshold) {
        this._look.isDragging = true;
        this._look.holdTime = 0;
        this._hideBreakRing();
        this.callbacks.onTouchAimClear?.();
      }

      if (this._look.isDragging) {
        // マイクラ iPad の自然な視点スワイプ感度
        const scale = this._look.pointerType === 'touch' ? 1.75 : 1.45;
        this.player.rotateByPixels(dx * scale, dy * scale);
      }
    });

    const endLook = (e) => {
      if (e.pointerId !== this._look.pointerId) return;
      const elapsed = performance.now() - this._look.downTime;
      const wasTap = !this._look.isDragging && !this._look.didBreak && elapsed < 360;
      const tapX = this._look.lastX;
      const tapY = this._look.lastY;

      this._look.pointerId = null;
      this._hideBreakRing();
      this.callbacks.onTouchAimClear?.();

      // 短いタップでタップ位置にブロック設置（マイクラ iPad の定番操作！）
      if (wasTap && this.interactionMode === 'touch') {
        this.callbacks.onPlaceAtScreen?.(tapX, tapY);
      }
    };

    this.canvas.addEventListener('pointerup', endLook);
    this.canvas.addEventListener('pointercancel', endLook);
  }

  _showBreakRing(x, y, progress) {
    this.breakRingEl.style.left = `${x}px`;
    this.breakRingEl.style.top = `${y}px`;
    this.breakRingEl.classList.remove('hidden');
    const offset = this._ringCircumference * (1 - Math.max(0, Math.min(1, progress)));
    this.breakRingCircle.style.strokeDashoffset = String(offset);
  }

  _hideBreakRing() {
    this.breakRingEl.classList.add('hidden');
    this.breakRingCircle.style.strokeDashoffset = String(this._ringCircumference);
  }

  /**
   * 毎フレーム呼び出し：長押し破壊リングの進行＆クロスヘアボタン長押しリピート処理
   */
  update(dt) {
    if (!this.player.isPlaying || this.player.isLocked) {
      this._hideBreakRing();
      return;
    }

    // 1. タッチ長押し破壊（マイクラ iPad の円形ゲージ）
    if (
      this.interactionMode === 'touch' &&
      this._look.pointerId !== null &&
      !this._look.isDragging
    ) {
      this._look.holdTime += dt;
      const grace = 0.14; // タップと区別する短い猶予
      const breakDuration = 0.36; // ゲージが満ちて破壊されるまでの秒数

      if (this._look.holdTime > grace) {
        const canBreak = this.callbacks.canBreakAtScreen?.(this._look.lastX, this._look.lastY);
        if (canBreak) {
          const progress = (this._look.holdTime - grace) / breakDuration;
          this._showBreakRing(this._look.lastX, this._look.lastY, progress);
          if (progress >= 1) {
            this.callbacks.onBreakAtScreen?.(this._look.lastX, this._look.lastY);
            this._look.didBreak = true;
            // 押し続ければ次のブロックも連続破壊できる
            this._look.holdTime = grace * 0.4;
            this._hideBreakRing();
          }
        } else {
          this._hideBreakRing();
        }
      }
    }

    // 2. ボタン操作（クロスヘア）モードの長押し連続設置・破壊
    if (this.interactionMode === 'crosshair' && (this._actionHold.place || this._actionHold.break)) {
      this._actionHold.cooldown -= dt;
      if (this._actionHold.cooldown <= 0) {
        if (this._actionHold.place) {
          this.callbacks.onPlaceCenter?.();
          this._actionHold.cooldown = 0.2;
        } else if (this._actionHold.break) {
          this.callbacks.onBreakCenter?.();
          this._actionHold.cooldown = 0.22;
        }
      }
    }
  }
}
