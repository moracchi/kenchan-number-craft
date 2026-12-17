import { BLOCK_STYLES, NUMBER_BLOCKS, getBlockDef } from '../config/blocks.js';

/**
 * HUD・ホットバー・上部クイックバー・ポーズメニュー・トースト通知を管理する UI クラス
 */
export class GameHUD {
  constructor(callbacks) {
    this.callbacks = callbacks;

    this.crosshair = document.getElementById('crosshair');
    this.modeBadge = document.getElementById('mode-badge');
    this.styleBadge = document.getElementById('style-badge');
    this.coordsText = document.getElementById('coords-text');
    this.blockCountText = document.getElementById('block-count-text');
    this.guidePanel = document.getElementById('hud-top-right');
    this.btnGuideToggle = document.getElementById('btn-guide-toggle');
    this.toastEl = document.getElementById('toast');

    this.topActionBar = document.getElementById('hud-top-center');
    this.btnTopMenu = document.getElementById('btn-top-menu');
    this.btnTopStyle = document.getElementById('btn-top-style');
    this.btnTopFly = document.getElementById('btn-top-fly');

    this.selectedLabel = document.getElementById('selected-label');
    this.hotbarEl = document.getElementById('hotbar');

    this.menuOverlay = document.getElementById('menu-overlay');
    this.btnPlay = document.getElementById('btn-play');
    this.btnPlayText = document.getElementById('btn-play-text');
    this.styleSelector = document.getElementById('style-selector');
    this.moveStyleSelector = document.getElementById('move-style-selector');
    this.interactionModeSelector = document.getElementById('interaction-mode-selector');
    this.btnStaircase = document.getElementById('btn-staircase');
    this.btnRespawn = document.getElementById('btn-respawn');
    this.btnClear = document.getElementById('btn-clear');
    this.toggleSound = document.getElementById('toggle-sound');
    this.sliderSensitivity = document.getElementById('slider-sensitivity');
    this.saveStatus = document.getElementById('save-status');
    this.btnExport = document.getElementById('btn-export');
    this.btnImport = document.getElementById('btn-import');
    this.fileImport = document.getElementById('file-import');

    this.slotElements = new Map();
    this.styleButtons = new Map();
    this._toastTimer = null;
    this._hasStartedOnce = false;
    this._menuVisible = true;

    this._buildHotbar();
    this._buildStyleButtons();
    this._bindEvents();
  }

  _buildHotbar() {
    this.hotbarEl.innerHTML = '';
    for (const block of NUMBER_BLOCKS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'hotbar-slot';
      btn.title = `${block.number} — ${block.name}（${block.colorLabel}）`;
      btn.dataset.blockId = String(block.id);

      const numBadge = document.createElement('span');
      numBadge.className = 'slot-number';
      numBadge.textContent = String(block.number);

      const img = document.createElement('img');
      img.alt = `${block.number} ${block.name}`;
      img.draggable = false;

      btn.appendChild(numBadge);
      btn.appendChild(img);

      // タッチ時に後ろのキャンバスへ貫通しないよう pointerdown で即時選択
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.callbacks.onSelectBlock?.(block.id);
      });

      this.hotbarEl.appendChild(btn);
      this.slotElements.set(block.id, { btn, img });
    }
  }

  _buildStyleButtons() {
    this.styleSelector.innerHTML = '';
    for (const style of BLOCK_STYLES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pill-btn';
      btn.textContent = style.label;
      btn.title = style.desc;
      btn.addEventListener('click', () => {
        this.callbacks.onChangeStyle?.(style.id);
      });
      this.styleSelector.appendChild(btn);
      this.styleButtons.set(style.id, btn);
    }
  }

  _bindEvents() {
    this.btnPlay.addEventListener('click', () => {
      this.callbacks.onPlay?.();
    });

    // 上部クイックバー（iPad でのプレイ中操作）
    this.btnTopMenu.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.callbacks.onOpenMenu?.();
    });

    this.btnTopStyle.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.callbacks.onCycleStyle?.();
    });

    this.btnTopFly.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.callbacks.onToggleFly?.();
    });

    this.btnGuideToggle.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.toggleGuide();
    });

    // いどうパッド種別（十字キー / スティック / PCマウス）
    this.moveStyleSelector.querySelectorAll('[data-move-style]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.callbacks.onChangeMoveStyle?.(btn.dataset.moveStyle);
      });
    });

    // ブロック操作方式（タップ設置・長押し破壊 / 中央照準＋ボタン）
    this.interactionModeSelector.querySelectorAll('[data-interaction]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.callbacks.onChangeInteractionMode?.(btn.dataset.interaction);
      });
    });

    this.btnStaircase.addEventListener('click', () => {
      this.callbacks.onBuildStaircase?.();
    });

    this.btnRespawn.addEventListener('click', () => {
      this.callbacks.onRespawn?.();
    });

    this.btnClear.addEventListener('click', () => {
      if (window.confirm('置いたブロックをすべて消して、さら地に戻しますか？')) {
        this.callbacks.onClearWorld?.();
      }
    });

    this.toggleSound.addEventListener('change', () => {
      this.callbacks.onToggleSound?.(this.toggleSound.checked);
    });

    this.sliderSensitivity.addEventListener('input', () => {
      this.callbacks.onChangeSensitivity?.(Number(this.sliderSensitivity.value));
    });

    this.btnExport.addEventListener('click', () => {
      this.callbacks.onExportWorld?.();
    });

    this.btnImport.addEventListener('click', () => {
      this.fileImport.value = '';
      this.fileImport.click();
    });

    this.fileImport.addEventListener('change', () => {
      const file = this.fileImport.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        this.callbacks.onImportWorld?.(String(reader.result || ''));
      };
      reader.readAsText(file);
    });
  }

  updateBlockPreviews(previewsById) {
    for (const [id, dataUrl] of previewsById.entries()) {
      const slot = this.slotElements.get(id);
      if (slot) {
        slot.img.src = dataUrl;
      }
    }
  }

  setSelectedBlock(blockId) {
    for (const [id, { btn }] of this.slotElements.entries()) {
      btn.classList.toggle('active', id === blockId);
    }
    const def = getBlockDef(blockId);
    if (def) {
      this.selectedLabel.textContent = `${def.number} — ${def.name}（${def.colorLabel}）`;
    }
  }

  setStyle(styleId) {
    for (const [id, btn] of this.styleButtons.entries()) {
      btn.classList.toggle('active', id === styleId);
    }
    const found = BLOCK_STYLES.find((s) => s.id === styleId);
    if (found) {
      this.styleBadge.textContent = found.label;
    }
  }

  setControlSettings({ moveStyle, interactionMode }) {
    this.moveStyleSelector.querySelectorAll('[data-move-style]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.moveStyle === moveStyle);
    });
    this.interactionModeSelector.querySelectorAll('[data-interaction]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.interaction === interactionMode);
    });
  }

  setSoundEnabled(enabled) {
    this.toggleSound.checked = Boolean(enabled);
  }

  setSensitivityMultiplier(mult) {
    this.sliderSensitivity.value = String(mult);
  }

  setMenuVisible(visible, showCrosshair = false) {
    this._menuVisible = visible;
    if (!visible) {
      this._hasStartedOnce = true;
    }
    this.btnPlayText.textContent = this._hasStartedOnce ? 'つづける' : 'あそぶ！';
    this.menuOverlay.classList.toggle('hidden', !visible);
    this.topActionBar.classList.toggle('hidden', visible);
    this.crosshair.classList.toggle('hidden', visible || !showCrosshair);
    this.toastEl.classList.toggle('menu-mode', visible);
  }

  setCrosshairVisible(visible) {
    this.crosshair.classList.toggle('hidden', this._menuVisible || !visible);
  }

  toggleGuide() {
    this.guidePanel.classList.toggle('collapsed');
  }

  updateStatus({ x, y, z, placedCount, isFlying, isSneaking }) {
    this.coordsText.textContent = `X: ${Math.floor(x)}  Y: ${Math.floor(y)}  Z: ${Math.floor(z)}`;
    this.blockCountText.textContent = `ブロック: ${placedCount}`;

    this.modeBadge.classList.remove('flying', 'sneaking');
    if (isFlying) {
      this.modeBadge.textContent = '🕊 とぶ';
      this.modeBadge.classList.add('flying');
      this.btnTopFly.textContent = '🚶 おりる';
      this.btnTopFly.classList.add('active');
    } else if (isSneaking) {
      this.modeBadge.textContent = '◇ しゃがむ';
      this.modeBadge.classList.add('sneaking');
      this.btnTopFly.textContent = '🕊 とぶ';
      this.btnTopFly.classList.remove('active');
    } else {
      this.modeBadge.textContent = '🚶 あるく';
      this.btnTopFly.textContent = '🕊 とぶ';
      this.btnTopFly.classList.remove('active');
    }
  }

  setSaveStatus(text) {
    this.saveStatus.textContent = text;
  }

  showToast(message, durationMs = 2000) {
    this.toastEl.textContent = message;
    this.toastEl.classList.add('show');
    if (this._toastTimer) clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => {
      this.toastEl.classList.remove('show');
    }, durationMs);
  }
}
