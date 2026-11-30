'use strict';

/**
 * 设置窗口渲染进程：控件变化立即通过 IPC 写回主进程，
 * 主进程负责持久化到 userData/settings.json，并广播给所有窗口。
 */

(() => {
  const api = window.pinshot && window.pinshot.settings;

  const TOGGLE_KEYS = [
    'autoHideEnabled',
    'hideEntirely',
    'clickThroughWhenHidden',
    'showPinBorder',
    'showPinShadow',
    'defaultPinDesktop',
  ];

  const navItems = Array.from(document.querySelectorAll('.nav-item'));
  const panes = Array.from(document.querySelectorAll('.pane'));
  const delaySlider = document.getElementById('delaySlider');
  const ghostSlider = document.getElementById('ghostSlider');
  const delayValue = document.getElementById('delayValue');
  const ghostValue = document.getElementById('ghostValue');
  const closeBtn = document.getElementById('closeBtn');
  const resetBtn = document.getElementById('resetBtn');
  const resetStatus = document.getElementById('resetStatus');
  const hotkeyWarning = document.getElementById('hotkeyWarning');
  const hotkeyWarningText = document.getElementById('hotkeyWarningText');
  const sidebarVersion = document.getElementById('sidebarVersion');
  const aboutVersion = document.getElementById('aboutVersion');
  const pinPreview = document.getElementById('pinPreview');
  const pinPreviewState = document.getElementById('pinPreviewState');
  let pendingDelay;
  let pendingGhost;

  function setSwitch(element, checked) {
    element.setAttribute('aria-checked', checked ? 'true' : 'false');
  }

  function isOn(key) {
    return document.getElementById(key).getAttribute('aria-checked') === 'true';
  }

  function updatePinPreview() {
    const autoHide = isOn('autoHideEnabled');
    const hideEntirely = isOn('hideEntirely');
    const percent = Number(ghostSlider.value);
    const visiblePercent = !autoHide ? 100 : hideEntirely ? 0 : percent;
    const label = !autoHide ? '保持可见' : hideEntirely ? '完全隐藏' : `淡出后 · ${percent}%`;

    delaySlider.disabled = !autoHide;
    ghostSlider.disabled = !autoHide || hideEntirely;
    document.getElementById('hideEntirely').disabled = !autoHide;
    document.getElementById('clickThroughWhenHidden').disabled = !autoHide;

    pinPreview.style.setProperty('--preview-visibility', visiblePercent / 100);
    pinPreview.toggleAttribute('data-border', isOn('showPinBorder'));
    pinPreview.toggleAttribute('data-shadow', isOn('showPinShadow'));
    pinPreviewState.textContent = label;
    pinPreview.setAttribute('aria-label', `贴图预览，正常显示与${label}`);
  }

  function updateSliderTrack(input) {
    const min = Number(input.min) || 0;
    const max = Number(input.max) || 100;
    const value = Number(input.value);
    const percent = max > min ? ((value - min) / (max - min)) * 100 : 0;
    input.style.setProperty('--pct', `${percent}%`);
  }

  function render(settings) {
    if (!settings) return;
    for (const key of TOGGLE_KEYS) {
      if (typeof settings[key] === 'boolean') {
        setSwitch(document.getElementById(key), settings[key]);
      }
    }

    const delay = Number(settings.autoHideDelay);
    if (Number.isFinite(delay) && !pendingDelay) {
      delaySlider.value = String(delay);
      updateSliderTrack(delaySlider);
      delayValue.textContent = `${delay.toFixed(1)} s`;
    }

    const ghostPercent = Math.round((Number(settings.ghostAlpha) || 0.15) * 100);
    if (!pendingGhost) {
      ghostSlider.value = String(ghostPercent);
      updateSliderTrack(ghostSlider);
      ghostValue.textContent = `${ghostPercent}%`;
    }

    if (settings.version) {
      if (sidebarVersion) sidebarVersion.textContent = `v${settings.version} · Windows`;
      if (aboutVersion) aboutVersion.textContent = `v${settings.version} · Windows`;
    }

    if (settings.hotkeyStatus) {
      const failed = Object.entries(settings.hotkeyStatus)
        .filter(([, ok]) => !ok)
        .map(([key]) => {
          const map = { capturePin: 'Ctrl+Shift+2', captureCopy: 'Ctrl+Shift+1', clipboardPin: 'Ctrl+Shift+3' };
          return map[key] || key;
        });
      if (hotkeyWarning) {
        hotkeyWarning.hidden = failed.length === 0;
        if (hotkeyWarningText && failed.length > 0) {
          hotkeyWarningText.textContent = `${failed.join('、')} 可能被其他应用占用，仍可从托盘菜单触发。`;
        }
      }
    }

    updatePinPreview();
  }

  function update(patch) {
    if (!api || !api.update) return;
    api.update(patch).catch((error) => console.error('保存设置失败', error));
  }

  function selectPane(pane) {
    if (!panes.some((section) => section.dataset.pane === pane)) return;
    for (const item of navItems) {
      const selected = item.dataset.pane === pane;
      item.classList.toggle('active', selected);
      if (selected) item.setAttribute('aria-current', 'page');
      else item.removeAttribute('aria-current');
    }
    for (const section of panes) section.hidden = section.dataset.pane !== pane;
  }

  for (const item of navItems) {
    item.addEventListener('click', () => selectPane(item.dataset.pane));
  }

  for (const key of TOGGLE_KEYS) {
    const element = document.getElementById(key);
    element.addEventListener('click', () => {
      const next = !isOn(key);
      setSwitch(element, next);
      updatePinPreview();
      update({ [key]: next });
    });
  }

  function scheduleDelayUpdate() {
    const value = Number(delaySlider.value);
    updateSliderTrack(delaySlider);
    delayValue.textContent = `${value.toFixed(1)} s`;
    clearTimeout(pendingDelay);
    pendingDelay = setTimeout(() => {
      pendingDelay = undefined;
      update({ autoHideDelay: value });
    }, 60);
  }

  function scheduleGhostUpdate() {
    const percent = Number(ghostSlider.value);
    updateSliderTrack(ghostSlider);
    ghostValue.textContent = `${percent}%`;
    updatePinPreview();
    clearTimeout(pendingGhost);
    pendingGhost = setTimeout(() => {
      pendingGhost = undefined;
      update({ ghostAlpha: percent / 100 });
    }, 60);
  }

  delaySlider.addEventListener('input', scheduleDelayUpdate);
  ghostSlider.addEventListener('input', scheduleGhostUpdate);

  function closeSettings() {
    if (pendingDelay) {
      clearTimeout(pendingDelay);
      update({ autoHideDelay: Number(delaySlider.value) });
    }
    if (pendingGhost) {
      clearTimeout(pendingGhost);
      update({ ghostAlpha: Number(ghostSlider.value) / 100 });
    }
    api?.close();
  }

  closeBtn.addEventListener('click', closeSettings);
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeSettings();
    }
  });

  resetBtn.addEventListener('click', async () => {
    if (!api || !api.reset) return;
    clearTimeout(pendingDelay);
    clearTimeout(pendingGhost);
    pendingDelay = undefined;
    pendingGhost = undefined;
    resetBtn.disabled = true;
    resetStatus.textContent = '';
    try {
      render(await api.reset());
      resetStatus.textContent = '已恢复默认设置';
    } catch (error) {
      console.error('恢复默认失败', error);
      resetStatus.textContent = '恢复失败，请重试';
    } finally {
      resetBtn.disabled = false;
    }
  });

  // 初始化
  updateSliderTrack(delaySlider);
  updateSliderTrack(ghostSlider);
  updatePinPreview();

  if (api) {
    api.onInit(render);
    api.onChange(render);
    api.onFocusPane((pane) => {
      if (pane) selectPane(pane);
    });
    api
      .get()
      .then(render)
      .catch((error) => console.error('读取设置失败', error));
  }
})();
