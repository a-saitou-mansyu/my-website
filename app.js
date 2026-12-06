(function () {
  'use strict';

  const STORAGE_KEY_SIZES = 'cutsize_presets_v1';

  const DEFAULT_SIZES = [
    { id: 's-400x400', width: 400, height: 400, enabled: true, label: 'スマホオーダー' },
    { id: 's-1080x752', width: 1080, height: 752, enabled: true, label: 'グランドメニュー' },
    { id: 's-1200x630', width: 1200, height: 630, enabled: false, label: 'OGP' }
  ];

  function defaultTransform() {
    return { scale: 1, offsetX: 0, offsetY: 0 };
  }

  const state = {
    sizes: loadSizes(),
    images: [], // { id, name, baseName, width, height, img, objectUrl, sharedTransform, perSizeTransform }
    activeImageId: null,
    selectedSizeId: null,
    syncSizes: false,
    bgColor: '#ffffff',
    format: 'image/jpeg',
    quality: 0.92,
    zipOutput: true
  };

  // DOM elements
  const els = {
    fileInput: document.getElementById('fileInput'),
    exportAllBtn: document.getElementById('exportAllBtn'),
    exportBtnText: document.getElementById('exportBtnText'),
    sizeList: document.getElementById('sizeList'),
    enabledSizeCount: document.getElementById('enabledSizeCount'),
    addSizeForm: document.getElementById('addSizeForm'),
    presetSizeSelect: document.getElementById('presetSizeSelect'),
    customSizeInputs: document.getElementById('customSizeInputs'),
    newWidth: document.getElementById('newWidth'),
    newHeight: document.getElementById('newHeight'),
    bgColorPicker: document.getElementById('bgColorPicker'),
    bgColorText: document.getElementById('bgColorText'),
    swatches: document.querySelectorAll('.swatch'),
    outputFormat: document.getElementById('outputFormat'),
    qualityGroup: document.getElementById('qualityGroup'),
    qualityRange: document.getElementById('qualityRange'),
    qualityValue: document.getElementById('qualityValue'),
    zipOutputCheckbox: document.getElementById('zipOutputCheckbox'),
    resetTransformBtn: document.getElementById('resetTransformBtn'),
    fitContainBtn: document.getElementById('fitContainBtn'),
    fitCoverBtn: document.getElementById('fitCoverBtn'),
    transformTargetBadge: document.getElementById('transformTargetBadge'),
    scaleRange: document.getElementById('scaleRange'),
    scaleValue: document.getElementById('scaleValue'),
    offsetXRange: document.getElementById('offsetXRange'),
    offsetXValue: document.getElementById('offsetXValue'),
    offsetYRange: document.getElementById('offsetYRange'),
    offsetYValue: document.getElementById('offsetYValue'),
    applyAllGroup: document.getElementById('applyAllGroup'),
    applyToAllImagesBtn: document.getElementById('applyToAllImagesBtn'),
    imageStrip: document.getElementById('imageStrip'),
    imageCountLabel: document.getElementById('imageCountLabel'),
    imageThumbList: document.getElementById('imageThumbList'),
    clearAllImagesBtn: document.getElementById('clearAllImagesBtn'),
    dropZone: document.getElementById('dropZone'),
    previewArea: document.getElementById('previewArea'),
    activeFileName: document.getElementById('activeFileName'),
    activeFileMeta: document.getElementById('activeFileMeta'),
    syncSizesCheckbox: document.getElementById('syncSizesCheckbox'),
    previewGrid: document.getElementById('previewGrid'),
    dragOverlay: document.getElementById('dragOverlay'),
    toast: document.getElementById('toast')
  };

  let toastTimer = null;
  function showToast(message) {
    els.toast.textContent = message;
    els.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      els.toast.hidden = true;
    }, 2800);
  }

  function loadSizes() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_SIZES);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch (_) {
      // ignore storage errors
    }
    return DEFAULT_SIZES.map((s) => ({ ...s }));
  }

  function saveSizes() {
    try {
      localStorage.setItem(STORAGE_KEY_SIZES, JSON.stringify(state.sizes));
    } catch (_) {
      // ignore storage errors
    }
  }

  function getEnabledSizes() {
    return state.sizes.filter((s) => s.enabled);
  }

  function getActiveImage() {
    return state.images.find((img) => img.id === state.activeImageId) || null;
  }

  function getTargetSizeId() {
    const enabled = getEnabledSizes();
    if (enabled.some((s) => s.id === state.selectedSizeId)) {
      return state.selectedSizeId;
    }
    return enabled[0] ? enabled[0].id : null;
  }

  function getTransformFor(imageItem, sizeId) {
    if (!imageItem) return defaultTransform();
    if (state.syncSizes || !sizeId) {
      return imageItem.sharedTransform;
    }
    if (!imageItem.perSizeTransform[sizeId]) {
      imageItem.perSizeTransform[sizeId] = { ...imageItem.sharedTransform };
    }
    return imageItem.perSizeTransform[sizeId];
  }

  function setTransformFor(imageItem, sizeId, patch) {
    if (!imageItem) return;
    if (state.syncSizes || !sizeId) {
      Object.assign(imageItem.sharedTransform, patch);
    } else {
      const current = getTransformFor(imageItem, sizeId);
      Object.assign(current, patch);
    }
  }

  function stripExtension(filename) {
    const dot = filename.lastIndexOf('.');
    return dot > 0 ? filename.slice(0, dot) : filename;
  }

  function getExtensionForFormat(format) {
    if (format === 'image/png') return 'png';
    if (format === 'image/webp') return 'webp';
    return 'jpg';
  }

  // 画像の描画（プレビュー・出力共通）
  function renderToCanvas(canvas, imageItem, sizeObj) {
    const ctx = canvas.getContext('2d');
    if (canvas.width !== sizeObj.width) canvas.width = sizeObj.width;
    if (canvas.height !== sizeObj.height) canvas.height = sizeObj.height;

    ctx.save();
    ctx.fillStyle = state.bgColor;
    ctx.fillRect(0, 0, sizeObj.width, sizeObj.height);

    const t = getTransformFor(imageItem, sizeObj.id);
    const containScale = Math.min(sizeObj.width / imageItem.width, sizeObj.height / imageItem.height);
    const drawScale = containScale * t.scale;
    const drawW = imageItem.width * drawScale;
    const drawH = imageItem.height * drawScale;

    const x = (sizeObj.width - drawW) / 2 + t.offsetX * (sizeObj.width / 2);
    const y = (sizeObj.height - drawH) / 2 + t.offsetY * (sizeObj.height / 2);

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(imageItem.img, x, y, drawW, drawH);
    ctx.restore();
  }

  // サイズリスト描画
  function renderSizeList() {
    els.sizeList.innerHTML = '';
    for (const size of state.sizes) {
      const item = document.createElement('div');
      item.className = 'size-item';

      const label = document.createElement('label');
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = size.enabled;
      checkbox.addEventListener('change', () => {
        size.enabled = checkbox.checked;
        saveSizes();
        updateAll();
      });

      const text = document.createElement('span');
      text.textContent = `${size.width} × ${size.height}`;

      label.appendChild(checkbox);
      label.appendChild(text);

      if (size.label) {
        const tag = document.createElement('span');
        tag.className = 'size-tag';
        tag.textContent = size.label;
        label.appendChild(tag);
      }

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'size-delete';
      delBtn.title = '削除';
      delBtn.textContent = '×';
      delBtn.addEventListener('click', () => {
        if (state.sizes.length <= 1) {
          showToast('出力サイズは最低1つ必要です');
          return;
        }
        state.sizes = state.sizes.filter((s) => s.id !== size.id);
        saveSizes();
        updateAll();
      });

      item.appendChild(label);
      item.appendChild(delBtn);
      els.sizeList.appendChild(item);
    }

    const enabledCount = getEnabledSizes().length;
    els.enabledSizeCount.textContent = `${enabledCount}件選択`;
  }

  // 画像サムネイル一覧描画
  function renderImageStrip() {
    const count = state.images.length;
    els.imageStrip.hidden = count === 0;
    els.dropZone.hidden = count > 0;
    els.previewArea.hidden = count === 0;
    els.applyAllGroup.hidden = count < 2;

    els.imageCountLabel.textContent = `${count}枚の画像`;
    els.imageThumbList.innerHTML = '';

    for (const item of state.images) {
      const card = document.createElement('div');
      card.className = 'thumb-card' + (item.id === state.activeImageId ? ' active' : '');
      card.title = item.name;
      card.addEventListener('click', () => {
        state.activeImageId = item.id;
        updateAll();
      });

      const img = document.createElement('img');
      img.src = item.objectUrl;
      img.alt = item.name;

      const name = document.createElement('div');
      name.className = 'thumb-name';
      name.textContent = item.name;

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'thumb-remove';
      removeBtn.title = '画像を削除';
      removeBtn.textContent = '×';
      removeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        removeImage(item.id);
      });

      card.appendChild(img);
      card.appendChild(name);
      card.appendChild(removeBtn);
      els.imageThumbList.appendChild(card);
    }
  }

  function removeImage(id) {
    const idx = state.images.findIndex((i) => i.id === id);
    if (idx === -1) return;
    URL.revokeObjectURL(state.images[idx].objectUrl);
    state.images.splice(idx, 1);
    if (state.activeImageId === id) {
      state.activeImageId = state.images[0] ? state.images[0].id : null;
    }
    updateAll();
  }

  // プレビューグリッド描画
  function renderPreviewGrid() {
    const activeImg = getActiveImage();
    const enabledSizes = getEnabledSizes();
    els.previewGrid.innerHTML = '';

    if (!activeImg) return;

    els.activeFileName.textContent = activeImg.name;
    els.activeFileMeta.textContent = `元サイズ: ${activeImg.width} × ${activeImg.height}px`;

    if (enabledSizes.length === 0) {
      const emptyMsg = document.createElement('p');
      emptyMsg.className = 'hint-text';
      emptyMsg.textContent = '左の「出力サイズ」から1つ以上チェックを入れてください。';
      els.previewGrid.appendChild(emptyMsg);
      return;
    }

    const targetSizeId = getTargetSizeId();

    for (const size of enabledSizes) {
      const card = document.createElement('div');
      card.className = 'preview-card' + (!state.syncSizes && size.id === targetSizeId ? ' selected' : '');
      card.dataset.sizeId = size.id;
      card.addEventListener('pointerdown', () => {
        if (!state.syncSizes && state.selectedSizeId !== size.id) {
          state.selectedSizeId = size.id;
          updateCardSelection();
          syncTransformControls();
        }
      });

      const header = document.createElement('div');
      header.className = 'preview-card-header';

      const title = document.createElement('span');
      title.className = 'preview-card-title';
      title.textContent = `${size.width} × ${size.height} px`;

      const sub = document.createElement('span');
      sub.className = 'preview-card-sub';
      sub.textContent = getExtensionForFormat(state.format).toUpperCase();

      header.appendChild(title);
      header.appendChild(sub);

      const canvasWrap = document.createElement('div');
      canvasWrap.className = 'preview-canvas-wrap';

      const canvas = document.createElement('canvas');
      canvas.className = 'preview-canvas';
      canvas.dataset.sizeId = size.id;
      renderToCanvas(canvas, activeImg, size);
      attachCanvasInteractions(canvas, size);

      canvasWrap.appendChild(canvas);

      const footer = document.createElement('div');
      footer.className = 'preview-card-footer';

      const hint = document.createElement('span');
      hint.className = 'preview-card-sub';
      hint.textContent = 'ドラッグで移動 / ホイールで拡縮';

      const singleBtn = document.createElement('button');
      singleBtn.type = 'button';
      singleBtn.className = 'btn btn-secondary btn-sm';
      singleBtn.textContent = 'このサイズを保存';
      singleBtn.addEventListener('click', () => exportSingle(activeImg, size));

      footer.appendChild(hint);
      footer.appendChild(singleBtn);

      card.appendChild(header);
      card.appendChild(canvasWrap);
      card.appendChild(footer);
      els.previewGrid.appendChild(card);
    }
  }

  function redrawAllCanvases() {
    const activeImg = getActiveImage();
    if (!activeImg) return;
    const enabledSizes = getEnabledSizes();
    const canvases = els.previewGrid.querySelectorAll('.preview-canvas');
    canvases.forEach((canvas) => {
      const size = enabledSizes.find((s) => s.id === canvas.dataset.sizeId);
      if (size) renderToCanvas(canvas, activeImg, size);
    });
  }

  // キャンバス上のドラッグ・ホイール操作
  function attachCanvasInteractions(canvas, sizeObj) {
    let dragging = false;
    let startX = 0;
    let startY = 0;
    let startOffsetX = 0;
    let startOffsetY = 0;

    canvas.addEventListener('pointerdown', (e) => {
      const activeImg = getActiveImage();
      if (!activeImg) return;
      state.selectedSizeId = sizeObj.id;
      if (!state.syncSizes) {
        updateCardSelection();
        syncTransformControls();
      }
      dragging = true;
      startX = e.clientX;
      startY = e.clientY;
      const t = getTransformFor(activeImg, sizeObj.id);
      startOffsetX = t.offsetX;
      startOffsetY = t.offsetY;
      canvas.setPointerCapture(e.pointerId);
    });

    canvas.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const activeImg = getActiveImage();
      if (!activeImg) return;
      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;

      const dx = ((e.clientX - startX) / rect.width) * 2;
      const dy = ((e.clientY - startY) / rect.height) * 2;

      setTransformFor(activeImg, sizeObj.id, {
        offsetX: clamp(startOffsetX + dx, -1.5, 1.5),
        offsetY: clamp(startOffsetY + dy, -1.5, 1.5)
      });
      syncTransformControls();
      redrawAllCanvases();
    });

    const stopDrag = (e) => {
      if (!dragging) return;
      dragging = false;
      if (canvas.hasPointerCapture(e.pointerId)) {
        canvas.releasePointerCapture(e.pointerId);
      }
    };
    canvas.addEventListener('pointerup', stopDrag);
    canvas.addEventListener('pointercancel', stopDrag);

    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const activeImg = getActiveImage();
      if (!activeImg) return;
      state.selectedSizeId = sizeObj.id;
      if (!state.syncSizes) {
        updateCardSelection();
      }
      const t = getTransformFor(activeImg, sizeObj.id);
      const factor = e.deltaY < 0 ? 1.06 : 0.94;
      const nextScale = clamp(t.scale * factor, 0.1, 3.0);
      setTransformFor(activeImg, sizeObj.id, { scale: nextScale });
      syncTransformControls();
      redrawAllCanvases();
    }, { passive: false });
  }

  function updateCardSelection() {
    const targetId = getTargetSizeId();
    els.previewGrid.querySelectorAll('.preview-card').forEach((card) => {
      card.classList.toggle('selected', !state.syncSizes && card.dataset.sizeId === targetId);
    });
  }

  function clamp(val, min, max) {
    return Math.min(max, Math.max(min, val));
  }

  // サイドバーのスライダー表示を同期
  function syncTransformControls() {
    const activeImg = getActiveImage();
    const hasImg = Boolean(activeImg);
    const controls = [
      els.scaleRange,
      els.offsetXRange,
      els.offsetYRange,
      els.resetTransformBtn,
      els.fitContainBtn,
      els.fitCoverBtn
    ];
    controls.forEach((el) => { el.disabled = !hasImg; });

    if (!activeImg) {
      els.transformTargetBadge.textContent = state.syncSizes ? '全サイズ連動' : 'サイズ別';
      els.scaleRange.value = 100;
      els.scaleValue.textContent = '100%';
      els.offsetXRange.value = 0;
      els.offsetXValue.textContent = '0%';
      els.offsetYRange.value = 0;
      els.offsetYValue.textContent = '0%';
      return;
    }

    const targetId = getTargetSizeId();
    if (state.syncSizes) {
      els.transformTargetBadge.textContent = '全サイズ連動';
    } else {
      const targetSize = getEnabledSizes().find((s) => s.id === targetId);
      els.transformTargetBadge.textContent = targetSize ? `${targetSize.width}×${targetSize.height}` : 'サイズ別';
    }

    const t = getTransformFor(activeImg, targetId);
    const scalePct = Math.round(t.scale * 100);
    const xPct = Math.round(t.offsetX * 100);
    const yPct = Math.round(t.offsetY * 100);

    els.scaleRange.value = clamp(scalePct, 10, 300);
    els.scaleValue.textContent = `${scalePct}%`;
    els.offsetXRange.value = clamp(xPct, -100, 100);
    els.offsetXValue.textContent = `${xPct}%`;
    els.offsetYRange.value = clamp(yPct, -100, 100);
    els.offsetYValue.textContent = `${yPct}%`;
  }

  function updateExportButton() {
    const imgCount = state.images.length;
    const sizeCount = getEnabledSizes().length;
    const total = imgCount * sizeCount;
    els.exportAllBtn.disabled = total === 0;

    if (total === 0) {
      els.exportBtnText.textContent = '一括出力';
    } else if (total === 1) {
      els.exportBtnText.textContent = 'ダウンロード (1ファイル)';
    } else {
      els.exportBtnText.textContent = `一括出力 (${total}ファイル)`;
    }
  }

  function updateAll() {
    renderSizeList();
    renderImageStrip();
    renderPreviewGrid();
    syncTransformControls();
    updateExportButton();
  }

  // ファイル読み込み
  async function addFiles(fileList) {
    const files = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
    if (files.length === 0) {
      showToast('画像ファイルを選択してください');
      return;
    }

    let added = 0;
    for (const file of files) {
      try {
        const item = await loadImageFile(file);
        state.images.push(item);
        if (!state.activeImageId) {
          state.activeImageId = item.id;
        }
        added++;
      } catch (_) {
        showToast(`${file.name} の読み込みに失敗しました`);
      }
    }

    if (added > 0) {
      updateAll();
      showToast(`${added}枚の画像を読み込みました`);
    }
  }

  function loadImageFile(file) {
    return new Promise((resolve, reject) => {
      const objectUrl = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        resolve({
          id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          name: file.name,
          baseName: stripExtension(file.name),
          width: img.naturalWidth,
          height: img.naturalHeight,
          img,
          objectUrl,
          sharedTransform: defaultTransform(),
          perSizeTransform: {}
        });
      };
      img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        reject(new Error('Image load error'));
      };
      img.src = objectUrl;
    });
  }

  // 出力処理
  function canvasToBlob(canvas, format, quality) {
    return new Promise((resolve, reject) => {
      canvas.toBlob(
        (blob) => {
          if (blob) resolve(blob);
          else reject(new Error('Canvas export failed'));
        },
        format,
        quality
      );
    });
  }

  function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function exportSingle(imageItem, sizeObj) {
    const offscreen = document.createElement('canvas');
    renderToCanvas(offscreen, imageItem, sizeObj);
    const ext = getExtensionForFormat(state.format);
    const blob = await canvasToBlob(offscreen, state.format, state.quality);
    const filename = `${imageItem.baseName}_${sizeObj.width}x${sizeObj.height}.${ext}`;
    triggerDownload(blob, filename);
    showToast(`${filename} を保存しました`);
  }

  async function exportAll() {
    const enabledSizes = getEnabledSizes();
    if (state.images.length === 0 || enabledSizes.length === 0) return;

    els.exportAllBtn.disabled = true;
    const prevText = els.exportBtnText.textContent;
    els.exportBtnText.textContent = '出力中...';

    try {
      const ext = getExtensionForFormat(state.format);
      const offscreen = document.createElement('canvas');
      const outputs = [];
      const usedNames = new Map();

      for (const imgItem of state.images) {
        for (const sizeObj of enabledSizes) {
          renderToCanvas(offscreen, imgItem, sizeObj);
          const blob = await canvasToBlob(offscreen, state.format, state.quality);

          const rawBase = `${imgItem.baseName}_${sizeObj.width}x${sizeObj.height}`;
          const count = usedNames.get(rawBase) || 0;
          usedNames.set(rawBase, count + 1);
          const uniqueBase = count === 0 ? rawBase : `${rawBase}_${count + 1}`;
          const filename = `${uniqueBase}.${ext}`;

          outputs.push({ filename, blob });
        }
      }

      if (outputs.length === 1) {
        triggerDownload(outputs[0].blob, outputs[0].filename);
        showToast(`${outputs[0].filename} を保存しました`);
      } else if (state.zipOutput && window.CutSizeZip) {
        const entries = [];
        for (const out of outputs) {
          const buf = await out.blob.arrayBuffer();
          entries.push({ name: out.filename, data: new Uint8Array(buf) });
        }
        const zipBlob = window.CutSizeZip.createZipBlob(entries);
        const now = new Date();
        const pad = (n) => String(n).padStart(2, '0');
        const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
        const zipName = `CutSize_${stamp}.zip`;
        triggerDownload(zipBlob, zipName);
        showToast(`${outputs.length}ファイルを ${zipName} にまとめました`);
      } else {
        for (let i = 0; i < outputs.length; i++) {
          triggerDownload(outputs[i].blob, outputs[i].filename);
          await new Promise((r) => setTimeout(r, 120));
        }
        showToast(`${outputs.length}ファイルを出力しました`);
      }
    } catch (err) {
      console.error(err);
      showToast('出力中にエラーが発生しました');
    } finally {
      els.exportBtnText.textContent = prevText;
      updateExportButton();
    }
  }

  // 背景色更新
  function setBgColor(hex) {
    if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return;
    state.bgColor = hex.toLowerCase();
    els.bgColorPicker.value = state.bgColor;
    els.bgColorText.value = state.bgColor;
    els.swatches.forEach((sw) => {
      sw.classList.toggle('active', sw.dataset.color.toLowerCase() === state.bgColor);
    });
    redrawAllCanvases();
  }

  // イベントリスナー登録
  function initEvents() {
    els.fileInput.addEventListener('change', (e) => {
      if (e.target.files.length > 0) {
        addFiles(e.target.files);
        e.target.value = '';
      }
    });

    els.dropZone.addEventListener('click', () => els.fileInput.click());
    els.dropZone.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        els.fileInput.click();
      }
    });

    // ウィンドウ全体のドラッグ＆ドロップ
    let dragDepth = 0;
    window.addEventListener('dragenter', (e) => {
      if (e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files')) {
        dragDepth++;
        els.dragOverlay.hidden = false;
        els.dropZone.classList.add('dragover');
      }
    });

    window.addEventListener('dragover', (e) => {
      e.preventDefault();
    });

    window.addEventListener('dragleave', () => {
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) {
        els.dragOverlay.hidden = true;
        els.dropZone.classList.remove('dragover');
      }
    });

    window.addEventListener('drop', (e) => {
      e.preventDefault();
      dragDepth = 0;
      els.dragOverlay.hidden = true;
      els.dropZone.classList.remove('dragover');
      if (e.dataTransfer && e.dataTransfer.files.length > 0) {
        addFiles(e.dataTransfer.files);
      }
    });

    // クリップボード貼り付け対応
    window.addEventListener('paste', (e) => {
      const items = e.clipboardData && e.clipboardData.items;
      if (!items) return;
      const files = [];
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const f = item.getAsFile();
          if (f) files.push(f);
        }
      }
      if (files.length > 0) addFiles(files);
    });

    // サイズ追加（プルダウン＋カスタム）
    els.presetSizeSelect.addEventListener('change', () => {
      const isCustom = els.presetSizeSelect.value === 'custom';
      els.customSizeInputs.hidden = !isCustom;
      els.newWidth.required = isCustom;
      els.newHeight.required = isCustom;
      if (isCustom) {
        els.newWidth.focus();
      }
    });

    els.addSizeForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const val = els.presetSizeSelect.value;
      let w;
      let h;
      let label;

      if (val === 'custom') {
        w = parseInt(els.newWidth.value, 10);
        h = parseInt(els.newHeight.value, 10);
        if (!w || !h || w < 16 || h < 16 || w > 8000 || h > 8000) {
          showToast('幅・高さは 16〜8000px で指定してください');
          return;
        }
        label = 'カスタム';
      } else {
        const [dims, presetLabel] = val.split('|');
        const [pw, ph] = dims.split('x').map((n) => parseInt(n, 10));
        w = pw;
        h = ph;
        label = presetLabel;
      }

      const exists = state.sizes.find((s) => s.width === w && s.height === h);
      if (exists) {
        exists.enabled = true;
        if (label) exists.label = label;
        showToast(`${label}（${w}×${h}）を有効にしました`);
      } else {
        state.sizes.push({
          id: `s-${w}x${h}-${Date.now()}`,
          width: w,
          height: h,
          enabled: true,
          label
        });
        showToast(`${label}（${w}×${h}）を追加しました`);
      }

      els.newWidth.value = '';
      els.newHeight.value = '';
      saveSizes();
      updateAll();
    });

    // 背景色
    els.bgColorPicker.addEventListener('input', (e) => setBgColor(e.target.value));
    els.bgColorText.addEventListener('change', (e) => {
      let val = e.target.value.trim();
      if (!val.startsWith('#')) val = '#' + val;
      if (/^#[0-9a-fA-F]{6}$/.test(val)) {
        setBgColor(val);
      } else {
        e.target.value = state.bgColor;
      }
    });
    els.swatches.forEach((sw) => {
      sw.addEventListener('click', () => setBgColor(sw.dataset.color));
    });

    // 出力形式 & 画質
    els.outputFormat.addEventListener('change', (e) => {
      state.format = e.target.value;
      els.qualityGroup.hidden = state.format === 'image/png';
      renderPreviewGrid();
    });

    els.qualityRange.addEventListener('input', (e) => {
      const val = parseInt(e.target.value, 10);
      state.quality = val / 100;
      els.qualityValue.textContent = `${val}%`;
    });

    els.zipOutputCheckbox.addEventListener('change', (e) => {
      state.zipOutput = e.target.checked;
    });

    // サイズ連動トグル
    els.syncSizesCheckbox.addEventListener('change', (e) => {
      state.syncSizes = e.target.checked;
      updateAll();
    });

    // スライダーでの位置・拡大率調整
    els.scaleRange.addEventListener('input', (e) => {
      const activeImg = getActiveImage();
      if (!activeImg) return;
      const pct = parseInt(e.target.value, 10);
      els.scaleValue.textContent = `${pct}%`;
      setTransformFor(activeImg, getTargetSizeId(), { scale: pct / 100 });
      redrawAllCanvases();
    });

    els.offsetXRange.addEventListener('input', (e) => {
      const activeImg = getActiveImage();
      if (!activeImg) return;
      const pct = parseInt(e.target.value, 10);
      els.offsetXValue.textContent = `${pct}%`;
      setTransformFor(activeImg, getTargetSizeId(), { offsetX: pct / 100 });
      redrawAllCanvases();
    });

    els.offsetYRange.addEventListener('input', (e) => {
      const activeImg = getActiveImage();
      if (!activeImg) return;
      const pct = parseInt(e.target.value, 10);
      els.offsetYValue.textContent = `${pct}%`;
      setTransformFor(activeImg, getTargetSizeId(), { offsetY: pct / 100 });
      redrawAllCanvases();
    });

    els.resetTransformBtn.addEventListener('click', () => {
      const activeImg = getActiveImage();
      if (!activeImg) return;
      setTransformFor(activeImg, getTargetSizeId(), defaultTransform());
      syncTransformControls();
      redrawAllCanvases();
    });

    els.fitContainBtn.addEventListener('click', () => {
      const activeImg = getActiveImage();
      if (!activeImg) return;
      setTransformFor(activeImg, getTargetSizeId(), { scale: 1, offsetX: 0, offsetY: 0 });
      syncTransformControls();
      redrawAllCanvases();
    });

    els.fitCoverBtn.addEventListener('click', () => {
      const activeImg = getActiveImage();
      if (!activeImg) return;
      const enabled = getEnabledSizes();
      const targetId = getTargetSizeId();
      const targetSize = enabled.find((s) => s.id === targetId) || enabled[0];
      if (!targetSize) return;

      const containScale = Math.min(targetSize.width / activeImg.width, targetSize.height / activeImg.height);
      const coverScale = Math.max(targetSize.width / activeImg.width, targetSize.height / activeImg.height);
      const relativeScale = containScale > 0 ? coverScale / containScale : 1;

      setTransformFor(activeImg, targetId, {
        scale: clamp(relativeScale, 0.1, 3.0),
        offsetX: 0,
        offsetY: 0
      });
      syncTransformControls();
      redrawAllCanvases();
    });

    els.applyToAllImagesBtn.addEventListener('click', () => {
      const activeImg = getActiveImage();
      if (!activeImg) return;
      for (const imgItem of state.images) {
        if (imgItem.id === activeImg.id) continue;
        imgItem.sharedTransform = { ...activeImg.sharedTransform };
        const copyPerSize = {};
        for (const [k, v] of Object.entries(activeImg.perSizeTransform)) {
          copyPerSize[k] = { ...v };
        }
        imgItem.perSizeTransform = copyPerSize;
      }
      showToast('現在の位置・サイズ設定を全画像に適用しました');
    });

    els.clearAllImagesBtn.addEventListener('click', () => {
      for (const imgItem of state.images) {
        URL.revokeObjectURL(imgItem.objectUrl);
      }
      state.images = [];
      state.activeImageId = null;
      updateAll();
    });

    els.exportAllBtn.addEventListener('click', exportAll);
  }

  initEvents();
  updateAll();
})();
