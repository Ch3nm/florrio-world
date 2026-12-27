// The derived JS calls these two functions at its existing network bridges.
// These functions never fabricate a response or change a message payload.
(() => {
  'use strict';

  // The frozen client draws its account and social controls on the canvas. Keep
  // the original renderer, but remove the Apple/Discord targets from its output
  // and input path before the client can expose them to the player.
  function installSocialUiFilter() {
    const hidden = [];
    let loginBackground;
    let loginBackgroundContext;
    let copying = false;
    const targetText = (value) =>
      /(?:apple|discord|アップル|ディスコード)/i.test(String(value));
    const point = (matrix, x, y) => ({
      x: matrix.a * x + matrix.c * y + matrix.e,
      y: matrix.b * x + matrix.d * y + matrix.f,
    });
    const rememberLoginBackground = (context) => {
      if (copying || !context.canvas || context.canvas.id !== 'canvas') return;
      if (!loginBackground || loginBackground.width !== context.canvas.width ||
          loginBackground.height !== context.canvas.height) {
        loginBackground = document.createElement('canvas');
        loginBackground.width = context.canvas.width;
        loginBackground.height = context.canvas.height;
        loginBackgroundContext = loginBackground.getContext('2d');
      }
      copying = true;
      loginBackgroundContext.setTransform(1, 0, 0, 1, 0, 0);
      loginBackgroundContext.clearRect(0, 0, loginBackground.width, loginBackground.height);
      loginBackgroundContext.drawImage(context.canvas, 0, 0);
      copying = false;
    };
    const captureRegion = (context, region) => {
      const x = Math.max(0, Math.floor(region.x));
      const y = Math.max(0, Math.floor(region.y));
      const right = Math.min(context.canvas.width, Math.ceil(region.x + region.width));
      const bottom = Math.min(context.canvas.height, Math.ceil(region.y + region.height));
      const width = right - x;
      const height = bottom - y;
      if (width <= 0 || height <= 0) return null;
      const snapshot = document.createElement('canvas');
      snapshot.width = width;
      snapshot.height = height;
      snapshot.getContext('2d').drawImage(
        context.canvas, x, y, width, height, 0, 0, width, height,
      );
      return { x, y, width, height, snapshot };
    };
    const restore = (context, region, source) => {
      if (!region || !source) return;
      copying = true;
      try {
        context.save();
        context.setTransform(1, 0, 0, 1, 0, 0);
        context.drawImage(
          source, region.x, region.y, region.width, region.height,
          region.x, region.y, region.width, region.height,
        );
        context.restore();
      } finally {
        copying = false;
      }
    };
    const hideTarget = function (text, x, y) {
      if (!targetText(text) || this.canvas?.id !== 'canvas') return false;
      const matrix = this.getTransform();
      const metrics = this.measureText(String(text));
      const center = point(matrix,
        x + (metrics.actualBoundingBoxRight - metrics.actualBoundingBoxLeft) / 2,
        y + (metrics.actualBoundingBoxDescent - metrics.actualBoundingBoxAscent) / 2);
      const scaleX = Math.max(0.01, Math.hypot(matrix.a, matrix.b));
      const scaleY = Math.max(0.01, Math.hypot(matrix.c, matrix.d));
      const loginButton = Boolean(loginBackground) && String(text).length <= 64 &&
        Math.abs(center.x - this.canvas.width / 2) < this.canvas.width * .2 &&
        center.y > this.canvas.height * .45 && center.y < this.canvas.height * .7;
      const width = (loginButton ? 220 : metrics.width + 32) * scaleX;
      const height = (loginButton ? 42 : 28) * scaleY;
      const region = {
        x: Math.max(0, (loginButton ? this.canvas.width / 2 : center.x) - width / 2),
        y: Math.max(0, center.y - height / 2),
        width: Math.min(this.canvas.width, width),
        height: Math.min(this.canvas.height, height),
      };
      const captured = loginButton ? null : captureRegion(this, region);
      if (!loginButton && !captured) return true;
      const target = captured ?? {
        x: Math.max(0, Math.floor(region.x)),
        y: Math.max(0, Math.floor(region.y)),
        width: Math.min(this.canvas.width, Math.ceil(region.x + region.width)) -
          Math.max(0, Math.floor(region.x)),
        height: Math.min(this.canvas.height, Math.ceil(region.y + region.height)) -
          Math.max(0, Math.floor(region.y)),
      };
      hidden.push(target);
      while (hidden.length > 64) hidden.shift();
      restore(this, target, loginButton ? loginBackground : captured.snapshot);
      return true;
    };
    const fillText = CanvasRenderingContext2D.prototype.fillText;
    const strokeText = CanvasRenderingContext2D.prototype.strokeText;
    const clearRect = CanvasRenderingContext2D.prototype.clearRect;
    CanvasRenderingContext2D.prototype.clearRect = function (...args) {
      if (this.canvas?.id === 'canvas' && args[2] >= this.canvas.width * .9 &&
          args[3] >= this.canvas.height * .9) {
        hidden.length = 0;
        loginBackground = undefined;
        loginBackgroundContext = undefined;
      }
      return clearRect.apply(this, args);
    };
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, ...rest) {
      if (hideTarget.call(this, text, x, y)) return;
      if (String(text) === 'florr.io') rememberLoginBackground(this);
      return fillText.call(this, text, x, y, ...rest);
    };
    CanvasRenderingContext2D.prototype.strokeText = function (text, x, y, ...rest) {
      if (hideTarget.call(this, text, x, y)) return;
      if (String(text) === 'florr.io') rememberLoginBackground(this);
      return strokeText.call(this, text, x, y, ...rest);
    };
    const block = (event) => {
      const canvas = event.currentTarget;
      const touch = event.changedTouches?.[0] ?? event.touches?.[0];
      const clientX = event.clientX ?? touch?.clientX;
      const clientY = event.clientY ?? touch?.clientY;
      if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) return;
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const x = (clientX - rect.left) * canvas.width / rect.width;
      const y = (clientY - rect.top) * canvas.height / rect.height;
      if (!hidden.some((region) => x >= region.x && x <= region.x + region.width &&
          y >= region.y && y <= region.y + region.height)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    const canvas = document.getElementById('canvas');
    if (!canvas) return;
    for (const type of [
      'pointerdown', 'pointerup', 'pointercancel', 'mousedown', 'mouseup', 'click',
      'touchstart', 'touchend',
    ]) canvas.addEventListener(type, block, { capture: true, passive: false });
    Object.defineProperty(window, '__worldSocialUiFilter', {
      value: Object.freeze({ hidden }),
      configurable: false,
    });
  }
  // installSocialUiFilter();
  if (window.__worldLocal) throw new Error('World local adapter already installed');
  const local = new URL(window.location.href);
  if (!['http:', 'https:'].includes(local.protocol)) {
    throw new Error('World local adapter requires HTTP or HTTPS');
  }
  // Apply before the frozen runtime reads its tutorial state.
  window.localStorage?.setItem('florrio_tutorial', 'complete');
  const runtime = window.Module;

  // Draw a native-styled "Super Craft" filter checkbox right after the chat
  // channel toggles (Local / Squad / Guild / Whisper), filter Super craft
  // notices live in the client chat buffer (matching Local/Squad/Guild/Whisper
  // behavior), and sync the preference with /world/accounts/chat-preferences.
  let syncSuperCraftChatEntries = () => {};
  function installSuperCraftChatToggle() {
    if (typeof CanvasRenderingContext2D === 'undefined') return;
    const storagePrefix = 'world_chat_super_craft';
    const tokenPattern = /^[0-9a-f]{64}$/;
    const channelRoles = new Map([
      ['Local', 0], ['附近', 0], ['地域', 0], ['Окр.', 0], ['Lân cận', 0],
      ['Squad', 1], ['小队', 1], ['小隊', 1], ['スクワッド', 1], ['Time', 1], ['Команда', 1], ['Đội', 1],
      ['Guild', 2], ['公会', 2], ['公會', 2], ['ギルド', 2], ['Clã', 2], ['Гильдия', 2], ['Hội', 2],
      ['Whisper', 3], ['密语', 3], ['密語', 3], ['囁き', 3], ['Sussurro', 3], ['Шёпот', 3], ['Thì thầm', 3],
    ]);
    const labelByWhisper = new Map([
      ['Whisper', 'Super Craft'],
      ['密语', '超级合成'],
      ['密語', '超級合成'],
      ['囁き', 'スーパークラフト'],
      ['Sussurro', 'Combinar Supremo'],
      ['Шёпот', 'Супер крафт'],
      ['Thì thầm', 'Chế tạo Siêu Đẳng'],
    ]);
    const labelByLang = new Map([
      ['zh-cn', '超级合成'],
      ['zh-tw', '超級合成'],
      ['ja-jp', 'スーパークラフト'],
      ['pt-br', 'Combinar Supremo'],
      ['ru-ru', 'Супер крафт'],
      ['vi-vn', 'Chế tạo Siêu Đẳng'],
    ]);
    const superCraftNoticePattern =
      /(?:has been crafted|合成了|合成出了|クラフトされた|foi combinad[oa]|был[аои]?\s+скрафчен|đã được chế tạo)/i;
    const resolveLabel = (whisperText) => {
      const fromWhisper = labelByWhisper.get(whisperText);
      if (fromWhisper) return fromWhisper;
      const lang = String(document?.documentElement?.lang || '').toLowerCase();
      return labelByLang.get(lang) || 'Super Craft';
    };

    const readStorage = (key) => {
      try {
        return typeof window.localStorage?.getItem === 'function'
          ? window.localStorage.getItem(key)
          : null;
      } catch {
        return null;
      }
    };
    const writeStorage = (key, value) => {
      try {
        window.localStorage?.setItem(key, value);
      } catch {}
    };

    // Lock this tab's account token from the initial URL (?token=...) before
    // bootstrap.js strips it, or from the first cp6_player_id read, so opening
    // two accounts in separate tabs never cross-contaminates preferences.
    const initialUrlToken = local.searchParams.get('token');
    let tabToken = typeof initialUrlToken === 'string' && tokenPattern.test(initialUrlToken)
      ? initialUrlToken
      : '';
    const readToken = () => {
      if (tabToken) return tabToken;
      const value = readStorage('cp6_player_id');
      if (typeof value === 'string' && tokenPattern.test(value)) {
        tabToken = value;
        return tabToken;
      }
      return '';
    };
    const storageKeyFor = (token) => (token ? `${storagePrefix}:${token}` : storagePrefix);

    const initialToken = readToken();
    const initialStored = readStorage(storageKeyFor(initialToken));
    let superCraftEnabled = initialStored !== null
      ? initialStored !== '0'
      : readStorage(storagePrefix) !== '0';
    let syncedToken = '';
    let lastSyncAttempt = 0;
    let syncInFlight = false;
    let postInFlight = false;
    let dirtySync = false;
    let toggleVersion = 0;

    // Native f2224 checkbox transition state (progress in [0, 1]).
    let checkProgress = superCraftEnabled ? 1 : 0;
    let checkAnimInit = false;
    let lastAnimAt = 0;

    const hiddenChatEntries = new Map();
    const utf8Decoder = typeof TextDecoder !== 'undefined' ? new TextDecoder('utf-8') : null;
    const decodeUtf8 = (bytes, ptr, len) => {
      if (len === 0 || ptr <= 0 || ptr + len > bytes.length) return '';
      const slice = bytes.subarray(ptr, ptr + len);
      if (utf8Decoder) return utf8Decoder.decode(slice);
      let out = '';
      for (let i = 0; i < slice.length; ++i) out += String.fromCharCode(slice[i]);
      return out;
    };
    const readSsoString = (bytes, words, addr) => {
      if (addr <= 0 || addr + 12 > bytes.length) return '';
      const tag = bytes[addr + 11];
      if (tag & 0x80) {
        const ptr = words[addr >>> 2];
        const len = words[(addr + 4) >>> 2];
        if (len > 4096) return '';
        return decodeUtf8(bytes, ptr, len);
      }
      return decodeUtf8(bytes, addr, tag);
    };
    const isSuperCraftChatEntry = (bytes, words, entry, lineCount) => {
      // Build 52618cae f521 (opcode 78 localized notice) sets entry+19=1 and channel
      // (entry+44)=6 while leaving entry+17=0; player chat uses channels 0..3.
      if (bytes[entry + 19] !== 1 || words[(entry + 44) >>> 2] !== 6) return false;
      const linesPtr = words[(entry + 12) >>> 2];
      if (!linesPtr || lineCount === 0 || lineCount > 16 || linesPtr + lineCount * 32 > bytes.length) {
        return false;
      }
      let hasSuperGreen = false;
      let rawText = '';
      let spacedText = '';
      for (let lineIdx = 0; lineIdx < lineCount; ++lineIdx) {
        const line = linesPtr + lineIdx * 32;
        const spanCount = words[line >>> 2];
        const spansPtr = words[(line + 8) >>> 2];
        if (!spansPtr || spanCount === 0 || spanCount > 64 || spansPtr + spanCount * 56 > bytes.length) {
          continue;
        }
        if (lineIdx > 0 && spacedText && !spacedText.endsWith(' ')) {
          spacedText += ' ';
        }
        for (let spanIdx = 0; spanIdx < spanCount; ++spanIdx) {
          const span = spansPtr + spanIdx * 56;
          if (bytes[span + 52] !== 0) continue;
          const textSpan = span + 4;
          const r = bytes[textSpan + 32];
          const g = bytes[textSpan + 33];
          const b = bytes[textSpan + 34];
          const chunk = readSsoString(bytes, words, textSpan + 20);
          if (!chunk) continue;
          if (r === 0x2b && g === 0xff && b === 0xa3) {
            hasSuperGreen = true;
          } else if (chunk.trim().length > 0) {
            return false;
          }
          rawText += chunk;
          spacedText += chunk;
        }
      }
      return hasSuperGreen &&
        (superCraftNoticePattern.test(spacedText) || superCraftNoticePattern.test(rawText));
    };

    // Build 52618cae. Chat history lives at 5818040 (stride 1632, count u8 at
    // 5818032). Toggle entry.lines_size (+4) to 0 while Super Craft is off so
    // f1959/f612/f3969 collapse the row to 0px immediately, and restore it when
    // re-enabled (or right before ring-buffer eviction at slot 0 of 100).
    syncSuperCraftChatEntries = () => {
      const bytes = runtime.HEAPU8;
      const words = runtime.HEAPU32;
      if (!bytes || !words || bytes.length < 5818040 + 1632 * 100) return;
      const count = bytes[5818032];
      if (count === 0 || count > 100) {
        hiddenChatEntries.clear();
        return;
      }
      const livePtrs = new Set();
      for (let i = 0; i < count; ++i) {
        const entry = 5818040 + i * 1632;
        const linesPtr = words[(entry + 12) >>> 2];
        if (!linesPtr) continue;
        livePtrs.add(linesPtr);
        const lineCountAddr = (entry + 4) >>> 2;
        const lineCount = words[lineCountAddr];
        if (hiddenChatEntries.has(linesPtr)) {
          if (superCraftEnabled || (count === 100 && i === 0)) {
            words[lineCountAddr] = hiddenChatEntries.get(linesPtr);
            hiddenChatEntries.delete(linesPtr);
          }
          continue;
        }
        if (!superCraftEnabled && lineCount > 0 && !(count === 100 && i === 0) &&
            isSuperCraftChatEntry(bytes, words, entry, lineCount)) {
          hiddenChatEntries.set(linesPtr, lineCount);
          words[lineCountAddr] = 0;
        }
      }
      for (const ptr of hiddenChatEntries.keys()) {
        if (!livePtrs.has(ptr)) hiddenChatEntries.delete(ptr);
      }
    };

    async function flushPost() {
      if (postInFlight || typeof window.fetch !== 'function') return;
      const token = readToken();
      if (!token) return;
      postInFlight = true;
      try {
        while (true) {
          const version = toggleVersion;
          const desired = superCraftEnabled;
          dirtySync = false;
          const response = await window.fetch('/world/accounts/chat-preferences', {
            method: 'POST',
            headers: {
              Authorization: 'Bearer ' + token,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ superCraft: desired }),
            cache: 'no-store',
            credentials: 'omit',
            referrerPolicy: 'no-referrer',
          });
          if (response.ok) {
            syncedToken = token;
          } else {
            dirtySync = true;
            break;
          }
          if (toggleVersion === version) break;
        }
      } catch {
        dirtySync = true;
      } finally {
        postInFlight = false;
      }
    }

    async function ensureSynced() {
      if (typeof window.fetch !== 'function') return;
      const token = readToken();
      if (!token) return;
      if (dirtySync) {
        if (!postInFlight) void flushPost();
        return;
      }
      if (token === syncedToken || syncInFlight) return;
      const now = performance.now();
      if (now - lastSyncAttempt < 2000) return;
      lastSyncAttempt = now;
      syncInFlight = true;
      const version = toggleVersion;
      try {
        const response = await window.fetch('/world/accounts/chat-preferences', {
          headers: { Authorization: 'Bearer ' + token },
          cache: 'no-store',
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
        });
        if (!response.ok) return;
        const data = await response.json();
        if (typeof data?.superCraft !== 'boolean') return;
        syncedToken = token;
        if (toggleVersion === version) {
          superCraftEnabled = data.superCraft;
          if (!checkAnimInit) checkProgress = superCraftEnabled ? 1 : 0;
          writeStorage(storageKeyFor(token), superCraftEnabled ? '1' : '0');
          syncSuperCraftChatEntries();
        } else {
          dirtySync = true;
          void flushPost();
        }
      } catch {}
      finally {
        syncInFlight = false;
      }
    }

    function togglePreference() {
      superCraftEnabled = !superCraftEnabled;
      toggleVersion += 1;
      dirtySync = true;
      const token = readToken();
      writeStorage(storageKeyFor(token), superCraftEnabled ? '1' : '0');
      syncSuperCraftChatEntries();
      void flushPost();
    }

    let reentrant = false;
    let activeBoxRect = null;
    let activePillRect = null;
    let pointerX = -1;
    let pointerY = -1;
    let pointerOnCanvas = false;
    let cursorForced = false;
    let lastPointerDownAt = -1e9;
    let lastPointerDownType = '';
    let lastTouchStartAt = -1e9;
    const recentRoundRects = [];
    const offscreenLabels = new WeakMap();
    const offscreenRoundRects = new WeakMap();
    const row = {
      count: 0,
      lastRole: -1,
      firstLeft: 0,
      lastRight: 0,
      centerY: 0,
      lastPill: null,
      gap: 0,
      time: -1e9,
    };

    const parseFontSize = (font) => {
      const match = /(\d+(?:\.\d+)?)px/.exec(String(font || ''));
      const size = match ? Number(match[1]) : 14;
      return Number.isFinite(size) && size > 0 ? size : 14;
    };
    const transformPoint = (m, x, y) => ({
      x: m.a * x + m.c * y + m.e,
      y: m.b * x + m.d * y + m.f,
    });
    const getMatrix = (ctx) => (
      typeof ctx.getTransform === 'function'
        ? ctx.getTransform()
        : { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }
    );
    const measureTextBox = (ctx, text, x, y, fontSize) => {
      const m = getMatrix(ctx);
      const scaleX = Math.max(0.01, Math.hypot(m.a, m.b));
      const scaleY = Math.max(0.01, Math.hypot(m.c, m.d));
      const metrics = typeof ctx.measureText === 'function' ? ctx.measureText(text) : null;
      const width = Number.isFinite(metrics?.width) ? metrics.width : text.length * fontSize * 0.6;
      let leftLocal = x;
      if (ctx.textAlign === 'center') leftLocal = x - width / 2;
      else if (ctx.textAlign === 'right' || ctx.textAlign === 'end') leftLocal = x - width;
      const rightLocal = leftLocal + width;
      const ascent = Number.isFinite(metrics?.actualBoundingBoxAscent) && metrics.actualBoundingBoxAscent > 0
        ? metrics.actualBoundingBoxAscent
        : fontSize * 0.75;
      const descent = Number.isFinite(metrics?.actualBoundingBoxDescent) && metrics.actualBoundingBoxDescent >= 0
        ? metrics.actualBoundingBoxDescent
        : fontSize * 0.25;
      let topLocal = y - ascent;
      let bottomLocal = y + descent;
      if (ctx.textBaseline === 'top' || ctx.textBaseline === 'hanging') {
        topLocal = y;
        bottomLocal = y + ascent + descent;
      } else if (ctx.textBaseline === 'middle') {
        const half = (ascent + descent) / 2;
        topLocal = y - half;
        bottomLocal = y + half;
      } else if (ctx.textBaseline === 'bottom') {
        topLocal = y - ascent - descent;
        bottomLocal = y;
      }
      const p0 = transformPoint(m, leftLocal, topLocal);
      const p1 = transformPoint(m, rightLocal, bottomLocal);
      const left = Math.min(p0.x, p1.x);
      const right = Math.max(p0.x, p1.x);
      const top = Math.min(p0.y, p1.y);
      const bottom = Math.max(p0.y, p1.y);
      return {
        left,
        top,
        right,
        bottom,
        width: right - left,
        height: bottom - top,
        cx: (left + right) / 2,
        cy: (top + bottom) / 2,
        scaleX,
        scaleY,
      };
    };

    const drawRoundedPath = (ctx, x, y, w, h, r) => {
      const radius = Math.max(0, Math.min(r, w / 2, h / 2));
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') {
        ctx.roundRect(x, y, w, h, radius);
      } else {
        ctx.moveTo(x + radius, y);
        ctx.lineTo(x + w - radius, y);
        ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
        ctx.lineTo(x + w, y + h - radius);
        ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
        ctx.lineTo(x + radius, y + h);
        ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
        ctx.lineTo(x, y + radius);
        ctx.quadraticCurveTo(x, y, x + radius, y);
        ctx.closePath();
      }
    };

    const isTouchEvent = (event) => (
      event.type === 'touchstart' || event.type === 'touchend' || event.pointerType === 'touch'
    );

    const hitTest = (x, y, touch = false) => {
      const rect = touch ? (activePillRect || activeBoxRect) : activeBoxRect;
      if (!rect) return false;
      if (performance.now() - rect.time > 500) return false;
      const padX = touch ? Math.max(2, (rect.bottom - rect.top) * 0.15) : 0;
      const padY = touch ? Math.max(4, (rect.bottom - rect.top) * 0.25) : 0;
      return x >= rect.left - padX && x <= rect.right + padX &&
        y >= rect.top - padY && y <= rect.bottom + padY;
    };

    const findEnclosingPill = (textBox, scale, now, blitRect) => {
      const minH = Math.max(10, 14 * scale);
      const maxH = Math.max(36, 42 * scale);
      for (let i = recentRoundRects.length - 1; i >= 0; --i) {
        const rect = recentRoundRects[i];
        if (now - rect.time > 35) break;
        if (rect.height < minH || rect.height > maxH) continue;
        if (textBox.cx >= rect.left && textBox.cx <= rect.right &&
            textBox.cy >= rect.top && textBox.cy <= rect.bottom) {
          return rect;
        }
      }
      if (blitRect && blitRect.height >= minH && blitRect.height <= maxH &&
          blitRect.width >= textBox.width + 12 * scale &&
          textBox.cx >= blitRect.left && textBox.cx <= blitRect.right &&
          textBox.cy >= blitRect.top && textBox.cy <= blitRect.bottom) {
        return blitRect;
      }
      return null;
    };

    const drawSuperCraftPill = (ctx, pillRect, textBox, scale, now, whisperText) => {
      const labelText = resolveLabel(whisperText);
      let u;
      let pillTop;
      let pillHeight;
      let pillRadius;
      let pillLeft;
      if (pillRect) {
        pillHeight = pillRect.height;
        u = Math.max(0.25, pillHeight / 24);
        pillTop = pillRect.top;
        pillRadius = pillRect.radius > 0 ? pillRect.radius : 3 * u;
        const gap = row.gap > 0 ? row.gap : 8 * u;
        pillLeft = pillRect.right + gap;
      } else {
        u = Math.max(0.25, scale);
        pillHeight = 24 * u;
        pillTop = textBox.cy - pillHeight / 2;
        pillRadius = 3 * u;
        const gap = 8 * u;
        pillLeft = textBox.right + 6 * u + gap;
      }

      const alpha = Number.isFinite(ctx.globalAlpha) ? Math.max(0, Math.min(1, ctx.globalAlpha)) : 1;
      if (alpha <= 0.01) return;

      reentrant = true;
      try {
        const target = superCraftEnabled ? 1 : 0;
        if (!checkAnimInit) {
          checkProgress = target;
          checkAnimInit = true;
        } else {
          const dt = Math.max(0, Math.min(250, now - lastAnimAt));
          const decay = Math.exp(-0.030649537425959442 * dt);
          checkProgress += (target - checkProgress) * (1 - decay);
          if (Math.abs(target - checkProgress) < 0.0005) checkProgress = target;
        }
        lastAnimAt = now;

        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        const fontSize = 14 * u;
        ctx.font = `700 ${fontSize}px Game, Microsoft YaHei, sans-serif`;
        const measured = typeof ctx.measureText === 'function' ? ctx.measureText(labelText) : null;
        const labelWidth = Number.isFinite(measured?.width) ? measured.width : labelText.length * fontSize * 0.58;
        const padLeft = 4 * u;
        const boxOuter = 16 * u;
        const textGap = 4.5 * u;
        const padRight = 6 * u;
        const pillWidth = padLeft + boxOuter + textGap + labelWidth + padRight;

        if (pillLeft + pillWidth > ctx.canvas.width - 2 * u) {
          const wrapGap = row.gap > 0 ? row.gap : 6 * u;
          const wrappedLeft = row.firstLeft > 0 ? row.firstLeft : Math.max(2 * u, ctx.canvas.width - pillWidth - 2 * u);
          const wrappedTop = pillTop - pillHeight - wrapGap;
          if (wrappedTop < 2 * u || wrappedLeft + pillWidth > ctx.canvas.width - 2 * u) {
            ctx.restore();
            return;
          }
          pillLeft = wrappedLeft;
          pillTop = wrappedTop;
        }

        // Native f2224 checkbox: 25x25 square with lineWidth=4 (total 29 units),
        // #666666 background, #333333 stroke, and 20*progress #dddddd center square.
        // Only the checkbox square itself is interactive (no pill hover highlight).
        const cbScale = boxOuter / 29;
        const boxCx = pillLeft + padLeft + boxOuter / 2;
        const boxCy = pillTop + pillHeight / 2;
        const halfBox = 12.5 * cbScale;
        activePillRect = {
          left: pillLeft,
          top: pillTop,
          right: pillLeft + pillWidth,
          bottom: pillTop + pillHeight,
          time: now,
        };
        activeBoxRect = {
          left: boxCx - halfBox,
          top: boxCy - halfBox,
          right: boxCx + halfBox,
          bottom: boxCy + halfBox,
          time: now,
        };

        // Keep cursor in sync with checkbox hover (WASM resets cursor on canvas).
        if (ctx.canvas.style) {
          const overBox = pointerOnCanvas &&
            pointerX >= activeBoxRect.left && pointerX <= activeBoxRect.right &&
            pointerY >= activeBoxRect.top && pointerY <= activeBoxRect.bottom;
          if (overBox) {
            ctx.canvas.style.cursor = 'pointer';
            cursorForced = true;
          } else if (cursorForced) {
            if (ctx.canvas.style.cursor === 'pointer') ctx.canvas.style.cursor = 'default';
            cursorForced = false;
          }
        }

        // Static pill background matching native Local / Squad / Guild / Whisper.
        ctx.globalAlpha = alpha;
        drawRoundedPath(ctx, pillLeft, pillTop, pillWidth, pillHeight, pillRadius);
        ctx.fillStyle = 'rgba(0, 0, 0, 0.30)';
        ctx.fill();

        // Native f2224 square checkbox with smooth center-scale transition.
        ctx.beginPath();
        if (typeof ctx.rect === 'function') {
          ctx.rect(boxCx - halfBox, boxCy - halfBox, 25 * cbScale, 25 * cbScale);
        } else {
          drawRoundedPath(ctx, boxCx - halfBox, boxCy - halfBox, 25 * cbScale, 25 * cbScale, 0);
        }
        ctx.fillStyle = '#666666';
        ctx.fill();
        ctx.lineWidth = 4 * cbScale;
        ctx.lineJoin = 'round';
        ctx.strokeStyle = '#333333';
        ctx.stroke();
        const inner = 20 * cbScale * checkProgress;
        if (inner > 0.25) {
          ctx.fillStyle = '#dddddd';
          if (typeof ctx.fillRect === 'function') {
            ctx.fillRect(boxCx - inner / 2, boxCy - inner / 2, inner, inner);
          } else {
            drawRoundedPath(ctx, boxCx - inner / 2, boxCy - inner / 2, inner, inner, 0);
            ctx.fill();
          }
        }

        // Label in Super rarity green with pure black outline (matching f401/f5306).
        const textX = pillLeft + padLeft + boxOuter + textGap;
        const textY = pillTop + pillHeight / 2 + 0.5 * u;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round';
        ctx.miterLimit = 2;
        ctx.lineWidth = Math.max(1.5, Math.trunc(fontSize * 0.24));
        ctx.strokeStyle = '#000000';
        ctx.strokeText(labelText, textX, textY);
        ctx.fillStyle = '#2bffa3';
        ctx.fillText(labelText, textX, textY);
        ctx.restore();
      } finally {
        reentrant = false;
      }
    };

    const onChannelDrawn = (ctx, role, text, textBox, scale, blitRect = null) => {
      const canvas = ctx.canvas;
      if (!canvas || canvas.id !== 'canvas') return;
      if (textBox.cy < 0 || textBox.left > canvas.width * 0.95) return;
      const now = performance.now();
      const pillRect = findEnclosingPill(textBox, scale, now, blitRect);
      const cy = pillRect ? (pillRect.top + pillRect.bottom) / 2 : textBox.cy;
      const left = pillRect ? pillRect.left : textBox.left;
      const right = pillRect ? pillRect.right : textBox.right;

      if (role === 0) {
        row.count = 1;
        row.lastRole = 0;
        row.firstLeft = left;
        row.lastRight = right;
        row.centerY = cy;
        row.lastPill = pillRect;
        row.gap = 0;
        row.time = now;
        return;
      }

      const aligned = row.count > 0 &&
        now - row.time <= 45 &&
        role > row.lastRole &&
        Math.abs(cy - row.centerY) <= Math.max(10, 14 * scale) &&
        left >= row.lastRight - Math.max(8, 10 * scale) &&
        left - row.lastRight <= Math.max(80, 140 * scale);
      if (!aligned) return;

      if (pillRect && row.lastPill) {
        const measuredGap = pillRect.left - row.lastPill.right;
        if (measuredGap > 0 && measuredGap < 36 * scale) row.gap = measuredGap;
      }
      row.count += 1;
      row.lastRole = role;
      row.lastRight = right;
      row.lastPill = pillRect;
      row.time = now;

      if (role === 3 && row.count >= 3) {
        void ensureSynced();
        drawSuperCraftPill(ctx, pillRect, textBox, scale, now, text);
      }
    };

    const patchContextPrototype = (proto) => {
      if (!proto) return;
      const origFillText = proto.fillText;
      if (typeof origFillText === 'function') {
        proto.fillText = function (text, x, y, ...rest) {
          const result = origFillText.call(this, text, x, y, ...rest);
          if (reentrant || !this.canvas) return result;
          const trimmed = String(text ?? '').trim();
          const role = channelRoles.get(trimmed);
          if (this.canvas.id === 'canvas') {
            if (role !== undefined) {
              const fontSize = parseFontSize(this.font);
              const box = measureTextBox(this, trimmed, x, y, fontSize);
              const scale = box.scaleY * (fontSize / 14);
              onChannelDrawn(this, role, trimmed, box, scale);
            }
          } else {
            const fontSize = parseFontSize(this.font);
            const box = measureTextBox(this, trimmed, x, y, fontSize);
            let entries = offscreenLabels.get(this.canvas);
            if (entries) {
              if (this.canvas.width <= 256 && this.canvas.height <= 64) {
                entries.length = 0;
              } else {
                for (let i = entries.length - 1; i >= 0; --i) {
                  const prev = entries[i];
                  if (prev.cx >= box.left - 2 && prev.cx <= box.right + 2 &&
                      prev.cy >= box.top - 2 && prev.cy <= box.bottom + 2) {
                    entries.splice(i, 1);
                  }
                }
              }
            }
            if (role !== undefined) {
              if (!entries) {
                entries = [];
                offscreenLabels.set(this.canvas, entries);
              }
              let attachedPill = null;
              const offRects = offscreenRoundRects.get(this.canvas);
              if (offRects) {
                const minH = Math.max(10, 14 * box.scaleY * (fontSize / 14));
                const maxH = Math.max(36, 42 * box.scaleY * (fontSize / 14));
                for (let i = offRects.length - 1; i >= 0; --i) {
                  const r = offRects[i];
                  if (r.height < minH || r.height > maxH) continue;
                  if (box.cx >= r.left && box.cx <= r.right && box.cy >= r.top && box.cy <= r.bottom) {
                    attachedPill = r;
                    break;
                  }
                }
              }
              entries.push({
                role,
                text: trimmed,
                left: box.left,
                top: box.top,
                right: box.right,
                bottom: box.bottom,
                cx: box.cx,
                cy: box.cy,
                fontSize,
                scaleX: box.scaleX,
                scaleY: box.scaleY,
                pill: attachedPill,
              });
              if (entries.length > 64) entries.shift();
            } else if (entries && entries.length === 0) {
              offscreenLabels.delete(this.canvas);
            }
          }
          return result;
        };
      }

      const origClearRect = proto.clearRect;
      if (typeof origClearRect === 'function') {
        proto.clearRect = function (x, y, w, h) {
          const result = origClearRect.call(this, x, y, w, h);
          if (reentrant || !this.canvas) return result;
          if (this.canvas.id === 'canvas') {
            if (w >= this.canvas.width * 0.9 && h >= this.canvas.height * 0.9) {
              recentRoundRects.length = 0;
              row.count = 0;
            }
          } else {
            const full = w >= this.canvas.width * 0.9 && h >= this.canvas.height * 0.9;
            if (full) {
              offscreenLabels.delete(this.canvas);
              offscreenRoundRects.delete(this.canvas);
            } else {
              const entries = offscreenLabels.get(this.canvas);
              if (entries) {
                const m = getMatrix(this);
                const p0 = transformPoint(m, x, y);
                const p1 = transformPoint(m, x + w, y + h);
                const left = Math.min(p0.x, p1.x);
                const right = Math.max(p0.x, p1.x);
                const top = Math.min(p0.y, p1.y);
                const bottom = Math.max(p0.y, p1.y);
                for (let i = entries.length - 1; i >= 0; --i) {
                  const item = entries[i];
                  if (item.cx >= left && item.cx <= right && item.cy >= top && item.cy <= bottom) {
                    entries.splice(i, 1);
                  }
                }
                if (entries.length === 0) offscreenLabels.delete(this.canvas);
              }
            }
          }
          return result;
        };
      }

      const origRoundRect = proto.roundRect;
      if (typeof origRoundRect === 'function') {
        proto.roundRect = function (x, y, w, h, radii) {
          const result = origRoundRect.call(this, x, y, w, h, radii);
          if (reentrant || !this.canvas) return result;
          const m = getMatrix(this);
          const p0 = transformPoint(m, x, y);
          const p1 = transformPoint(m, x + w, y + h);
          const left = Math.min(p0.x, p1.x);
          const right = Math.max(p0.x, p1.x);
          const top = Math.min(p0.y, p1.y);
          const bottom = Math.max(p0.y, p1.y);
          const width = right - left;
          const height = bottom - top;
          if (height >= 10 && height <= 120 && width >= 20 && width <= 480) {
            const rawRadius = Array.isArray(radii) ? Number(radii[0]) : Number(radii);
            const scaleY = Math.max(0.01, Math.hypot(m.c, m.d));
            const record = {
              left,
              top,
              right,
              bottom,
              width,
              height,
              radius: Number.isFinite(rawRadius) && rawRadius > 0 ? rawRadius * scaleY : 0,
              time: performance.now(),
            };
            if (this.canvas.id === 'canvas') {
              recentRoundRects.push(record);
              if (recentRoundRects.length > 32) recentRoundRects.shift();
            } else {
              let list = offscreenRoundRects.get(this.canvas);
              if (!list) {
                list = [];
                offscreenRoundRects.set(this.canvas, list);
              }
              list.push(record);
              if (list.length > 32) list.shift();
            }
          }
          return result;
        };
      }
    };

    patchContextPrototype(CanvasRenderingContext2D.prototype);
    if (typeof OffscreenCanvasRenderingContext2D !== 'undefined') {
      patchContextPrototype(OffscreenCanvasRenderingContext2D.prototype);
    }

    const origDrawImage = CanvasRenderingContext2D.prototype.drawImage;
    if (typeof origDrawImage === 'function') {
      CanvasRenderingContext2D.prototype.drawImage = function (...args) {
        const result = origDrawImage.apply(this, args);
        if (reentrant || this.canvas?.id !== 'canvas') return result;
        const source = args[0];
        const entries = source ? offscreenLabels.get(source) : undefined;
        if (!entries || entries.length === 0) return result;
        const srcWidth = Number(source.width) || 0;
        const srcHeight = Number(source.height) || 0;
        if (srcWidth <= 0 || srcHeight <= 0) return result;

        let sx = 0;
        let sy = 0;
        let sw = srcWidth;
        let sh = srcHeight;
        let dx;
        let dy;
        let dw;
        let dh;
        if (args.length === 3) {
          dx = args[1];
          dy = args[2];
          dw = srcWidth;
          dh = srcHeight;
        } else if (args.length === 5) {
          dx = args[1];
          dy = args[2];
          dw = args[3];
          dh = args[4];
        } else if (args.length >= 9) {
          sx = args[1];
          sy = args[2];
          sw = args[3];
          sh = args[4];
          dx = args[5];
          dy = args[6];
          dw = args[7];
          dh = args[8];
        } else {
          return result;
        }
        if (!(sw > 0 && sh > 0 && dw > 0 && dh > 0)) return result;

        const matchedList = [];
        for (let i = 0; i < entries.length; ++i) {
          const entry = entries[i];
          if (entry.cx < sx - 4 || entry.cx > sx + sw + 4 ||
              entry.cy < sy - 4 || entry.cy > sy + sh + 4) continue;
          matchedList.push(entry);
        }
        if (matchedList.length === 0) return result;
        if (matchedList.length === 1 && args.length >= 9) {
          const entry = matchedList[0];
          const ew = Math.max(1, entry.right - entry.left);
          const eh = Math.max(1, entry.bottom - entry.top);
          if (sw > ew * 4 + 48 || sh > eh * 4 + 48) return result;
        }

        const m = getMatrix(this);
        const rx = dw / sw;
        const ry = dh / sh;
        const blitP0 = transformPoint(m, dx, dy);
        const blitP1 = transformPoint(m, dx + dw, dy + dh);
        const bLeft = Math.min(blitP0.x, blitP1.x);
        const bRight = Math.max(blitP0.x, blitP1.x);
        const bTop = Math.min(blitP0.y, blitP1.y);
        const bBottom = Math.max(blitP0.y, blitP1.y);
        const blitRect = matchedList.length === 1 ? {
          left: bLeft,
          top: bTop,
          right: bRight,
          bottom: bBottom,
          width: bRight - bLeft,
          height: bBottom - bTop,
          radius: 0,
        } : null;

        for (let i = 0; i < matchedList.length; ++i) {
          const matched = matchedList[i];
          const textP0 = transformPoint(m, dx + (matched.left - sx) * rx, dy + (matched.top - sy) * ry);
          const textP1 = transformPoint(m, dx + (matched.right - sx) * rx, dy + (matched.bottom - sy) * ry);
          const tLeft = Math.min(textP0.x, textP1.x);
          const tRight = Math.max(textP0.x, textP1.x);
          const tTop = Math.min(textP0.y, textP1.y);
          const tBottom = Math.max(textP0.y, textP1.y);
          const textBox = {
            left: tLeft,
            top: tTop,
            right: tRight,
            bottom: tBottom,
            width: tRight - tLeft,
            height: tBottom - tTop,
            cx: (tLeft + tRight) / 2,
            cy: (tTop + tBottom) / 2,
          };
          let mappedPill = blitRect;
          if (matched.pill) {
            const p0 = transformPoint(m, dx + (matched.pill.left - sx) * rx, dy + (matched.pill.top - sy) * ry);
            const p1 = transformPoint(m, dx + (matched.pill.right - sx) * rx, dy + (matched.pill.bottom - sy) * ry);
            const pLeft = Math.min(p0.x, p1.x);
            const pRight = Math.max(p0.x, p1.x);
            const pTop = Math.min(p0.y, p1.y);
            const pBottom = Math.max(p0.y, p1.y);
            mappedPill = {
              left: pLeft,
              top: pTop,
              right: pRight,
              bottom: pBottom,
              width: pRight - pLeft,
              height: pBottom - pTop,
              radius: matched.pill.radius * Math.hypot(m.c, m.d) * ry,
            };
          }
          const scale = Math.max(0.01, Math.hypot(m.c, m.d) * ry * matched.scaleY * (matched.fontSize / 14));
          onChannelDrawn(this, matched.role, matched.text, textBox, scale, mappedPill);
        }
        return result;
      };
    }

    const eventToCanvasPoint = (event) => {
      const canvas = document.getElementById('canvas');
      if (!canvas) return null;
      const touch = event.changedTouches?.[0] ?? event.touches?.[0];
      const clientX = event.clientX ?? touch?.clientX;
      const clientY = event.clientY ?? touch?.clientY;
      if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) return null;
      const rect = typeof canvas.getBoundingClientRect === 'function' ? canvas.getBoundingClientRect() : null;
      if (!rect || !rect.width || !rect.height) return null;
      return {
        canvas,
        x: (clientX - rect.left) * canvas.width / rect.width,
        y: (clientY - rect.top) * canvas.height / rect.height,
      };
    };

    const handleMove = (event) => {
      const pt = eventToCanvasPoint(event);
      if (!pt) {
        pointerOnCanvas = false;
        return;
      }
      pointerOnCanvas = true;
      pointerX = pt.x;
      pointerY = pt.y;
      const over = hitTest(pt.x, pt.y);
      if (over) {
        if (pt.canvas.style) pt.canvas.style.cursor = 'pointer';
        cursorForced = true;
      } else if (cursorForced) {
        if (pt.canvas.style && pt.canvas.style.cursor === 'pointer') pt.canvas.style.cursor = '';
        cursorForced = false;
      }
    };

    const handlePress = (event) => {
      const pt = eventToCanvasPoint(event);
      if (!pt) return;
      const now = performance.now();
      const touch = isTouchEvent(event);
      const recentTouch = now - lastTouchStartAt <= 500 ||
        (lastPointerDownType === 'touch' && now - lastPointerDownAt <= 500);
      const useTouchHitbox = touch ||
        (recentTouch && (event.type === 'mousedown' || event.type === 'mouseup' || event.type === 'click'));
      if (!hitTest(pt.x, pt.y, useTouchHitbox)) return;

      const isPrimary = event.type === 'touchstart' || event.button === undefined || event.button === 0;
      if (isPrimary) {
        if (event.type === 'pointerdown') {
          const duplicateTouch = touch && now - lastTouchStartAt <= 80;
          lastPointerDownAt = now;
          lastPointerDownType = event.pointerType || 'mouse';
          if (!duplicateTouch) togglePreference();
        } else if (event.type === 'touchstart') {
          const duplicatePointer = lastPointerDownType === 'touch' && now - lastPointerDownAt <= 80;
          lastTouchStartAt = now;
          if (!duplicatePointer) togglePreference();
        } else if (event.type === 'mousedown' &&
            now - lastPointerDownAt > 500 && now - lastTouchStartAt > 500) {
          lastPointerDownAt = now;
          lastPointerDownType = 'mouse';
          togglePreference();
        }
      }
      if (typeof event.preventDefault === 'function') event.preventDefault();
      if (typeof event.stopImmediatePropagation === 'function') event.stopImmediatePropagation();
    };

    if (typeof window.addEventListener === 'function') {
      window.addEventListener('pointermove', handleMove, { capture: true, passive: true });
      window.addEventListener('mousemove', handleMove, { capture: true, passive: true });
      window.addEventListener('blur', () => { pointerOnCanvas = false; }, { passive: true });
      for (const type of [
        'pointerdown', 'pointerup', 'pointercancel',
        'mousedown', 'mouseup', 'click',
        'touchstart', 'touchend',
      ]) {
        window.addEventListener(type, handlePress, { capture: true, passive: false });
      }
    }

    void ensureSynced();
    Object.defineProperty(window, '__worldSuperCraftChatToggle', {
      value: Object.freeze({
        isEnabled: () => superCraftEnabled,
        getBoxRect: () => (activeBoxRect ? { ...activeBoxRect } : null),
        getRect: () => (activePillRect ? { ...activePillRect } : null),
      }),
      configurable: false,
    });
  }
  installSuperCraftChatToggle();

  // Guild UI enhancer:
  // 1. Replaces native UI/Guild/Leader text on Officer rows with localized "(Officer)"
  //    across all 7 client languages while preserving exact native layout/outline/scroll.
  // 2. Replaces native UI/Guild/Members count with the real total out of 200 and draws
  //    native-styled "◀ 1/2 ▶" pagination controls when totalMembers > 100.
  function installGuildUiEnhancer() {
    if (typeof CanvasRenderingContext2D === 'undefined') return;
    const tokenPattern = /^[0-9a-f]{64}$/;
    const initialUrlToken = local.searchParams.get('token');
    let tabToken = typeof initialUrlToken === 'string' && tokenPattern.test(initialUrlToken)
      ? initialUrlToken
      : '';
    const readToken = () => {
      if (tabToken) return tabToken;
      try {
        const value = window.localStorage?.getItem('cp6_player_id');
        if (typeof value === 'string' && tokenPattern.test(value)) {
          tabToken = value;
          return tabToken;
        }
      } catch {}
      return '';
    };

    const leaderToOfficer = new Map([
      ['(Leader)', { officer: '(Officer)', lang: 'en_US' }],
      ['（会长）', { officer: '（官员）', lang: 'zh_CN' }],
      ['(公會會長)', { officer: '(公會官員)', lang: 'zh_TW' }],
      ['（リーダー）', { officer: '（オフィサー）', lang: 'ja_JP' }],
      ['(Líder)', { officer: '(Oficial)', lang: 'pt_BR' }],
      ['(Лидер)', { officer: '(Офицер)', lang: 'ru_RU' }],
      ['(Thủ Lĩnh)', { officer: '(Sĩ Quan)', lang: 'vi_VN' }],
    ]);
    const officerButtonLabelByLang = new Map([
      ['en_US', 'Officer'],
      ['zh_CN', '官员'],
      ['zh_TW', '官員'],
      ['ja_JP', '役員'],
      ['pt_BR', 'Oficial'],
      ['ru_RU', 'Офицер'],
      ['vi_VN', 'Sĩ Quan'],
    ]);
    let activeGuildLang = 'en_US';
    const leaderLabels = [...leaderToOfficer.keys()];
    const memberHeaderPatterns = [
      { lang: 'en_US', re: /^Members? \(\d+\)$/, format: (n, max) => `Members (${n}/${max})` },
      { lang: 'zh_CN', re: /^共有\d+个成员$/, format: (n, max) => `共有${n}/${max}个成员` },
      { lang: 'zh_TW', re: /^成員數量 \(\d+\)$/, format: (n, max) => `成員數量 (${n}/${max})` },
      { lang: 'ja_JP', re: /^メンバー（\d+）$/, format: (n, max) => `メンバー（${n}/${max}）` },
      { lang: 'pt_BR', re: /^Membros \(\d+\)$/, format: (n, max) => `Membros (${n}/${max})` },
      { lang: 'ru_RU', re: /^Участник(?:и)? \(\d+\)$/, format: (n, max) => `Участники (${n}/${max})` },
      { lang: 'vi_VN', re: /^Thành viên \(\d+\)$/, format: (n, max) => `Thành viên (${n}/${max})` },
    ];

    const leaveButtonLabels = new Set([
      'Leave',
      '离开',
      '退出',
      '脱退',
      'Sair',
      'Покинуть',
      'Rời',
    ]);
    const guildSlashCommandRe = /^\/(officer|officers|promote|demote|gkick|guild-page)(?:\s|$)/i;

    const matchMembersHeader = (text) => {
      for (let i = 0; i < memberHeaderPatterns.length; ++i) {
        if (memberHeaderPatterns[i].re.test(text)) return memberHeaderPatterns[i];
      }
      return null;
    };

    const matchLeaderSuffix = (text) => {
      for (let i = 0; i < leaderLabels.length; ++i) {
        const label = leaderLabels[i];
        if (text.endsWith(label)) {
          const info = leaderToOfficer.get(label);
          return {
            prefix: text.slice(0, text.length - label.length).trim(),
            leaderLabel: label,
            officerLabel: info.officer,
            lang: info.lang,
          };
        }
      }
      return null;
    };

    let guildState = {
      inGuild: false,
      name: '',
      tag: '',
      leaderName: '',
      totalMembers: 0,
      maxMembers: 200,
      page: 0,
      pageCount: 1,
      pageSize: 100,
      officerCount: 0,
      maxOfficers: 10,
      isLeader: false,
      isOfficer: false,
      officerNames: [],
      memberNames: [],
    };
    let officerNameSet = new Set();
    let memberNameMap = new Map();
    let leaderNameLower = '';
    let lastFetchAt = 0;
    let fetchInFlight = false;
    let pagePostInFlight = false;
    let officerPostInFlight = false;

    const applyGuildState = (data) => {
      if (!data || typeof data !== 'object') return;
      guildState = {
        inGuild: Boolean(data.inGuild),
        name: String(data.name || ''),
        tag: String(data.tag || ''),
        leaderName: String(data.leaderName || ''),
        totalMembers: Number(data.totalMembers) || 0,
        maxMembers: Number(data.maxMembers) || 200,
        page: Number(data.page) || 0,
        pageCount: Math.max(1, Number(data.pageCount) || 1),
        pageSize: Number(data.pageSize) || 100,
        officerCount: Number(data.officerCount) || 0,
        maxOfficers: Number(data.maxOfficers) || 10,
        isLeader: Boolean(data.isLeader),
        isOfficer: Boolean(data.isOfficer),
        officerNames: Array.isArray(data.officerNames) ? data.officerNames.map(String) : [],
        memberNames: Array.isArray(data.memberNames) ? data.memberNames.map(String) : [],
      };
      officerNameSet = new Set(guildState.officerNames.map((n) => n.toLowerCase()));
      memberNameMap = new Map();
      for (const n of guildState.memberNames) {
        if (n) memberNameMap.set(n.toLowerCase(), n);
      }
      if (guildState.leaderName) memberNameMap.set(guildState.leaderName.toLowerCase(), guildState.leaderName);
      for (const n of guildState.officerNames) {
        if (n) memberNameMap.set(n.toLowerCase(), n);
      }
      leaderNameLower = guildState.leaderName.toLowerCase();
    };

    async function refreshGuildState(force = false) {
      if (fetchInFlight || typeof window.fetch !== 'function') return;
      const now = performance.now();
      if (!force && now - lastFetchAt < 1500) return;
      const token = readToken();
      if (!token) return;
      lastFetchAt = now;
      fetchInFlight = true;
      try {
        const resp = await window.fetch('/world/accounts/guild-ui', {
          headers: { Authorization: 'Bearer ' + token },
          cache: 'no-store',
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
        });
        if (resp.ok) applyGuildState(await resp.json());
      } catch {}
      finally {
        fetchInFlight = false;
      }
    }

    let pendingGuildPage = null;
    async function requestGuildPage(targetPage) {
      if (typeof window.fetch !== 'function') return;
      const token = readToken();
      if (!token) return;
      const clamped = Math.max(0, Math.min(guildState.pageCount - 1, targetPage));
      if (clamped === guildState.page && pendingGuildPage === null) return;
      if (pagePostInFlight) {
        pendingGuildPage = clamped;
        return;
      }
      pagePostInFlight = true;
      const prevPage = guildState.page;
      guildState = { ...guildState, page: clamped };
      try {
        const resp = await window.fetch('/world/accounts/guild-ui', {
          method: 'POST',
          headers: {
            Authorization: 'Bearer ' + token,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ page: clamped }),
          cache: 'no-store',
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
        });
        if (resp.ok) {
          applyGuildState(await resp.json());
        } else {
          guildState = { ...guildState, page: prevPage };
        }
      } catch {
        guildState = { ...guildState, page: prevPage };
      } finally {
        pagePostInFlight = false;
        lastFetchAt = performance.now();
        if (pendingGuildPage !== null) {
          const nextPage = pendingGuildPage;
          pendingGuildPage = null;
          if (nextPage !== guildState.page) void requestGuildPage(nextPage);
        }
      }
    }

    async function requestSetOfficer(targetName, promote) {
      if (officerPostInFlight || typeof window.fetch !== 'function' || !targetName) return;
      const token = readToken();
      if (!token) return;
      officerPostInFlight = true;
      const lower = targetName.toLowerCase();
      const prevOfficers = [...guildState.officerNames];
      const nextOfficers = promote
        ? (officerNameSet.has(lower) ? prevOfficers : [...prevOfficers, targetName])
        : prevOfficers.filter((n) => n.toLowerCase() !== lower);
      applyGuildState({
        ...guildState,
        officerNames: nextOfficers,
        officerCount: nextOfficers.length,
      });
      try {
        const resp = await window.fetch('/world/accounts/guild-ui', {
          method: 'POST',
          headers: {
            Authorization: 'Bearer ' + token,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ action: 'set-officer', name: targetName, officer: Boolean(promote) }),
          cache: 'no-store',
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
        });
        if (resp.ok) {
          applyGuildState(await resp.json());
        } else {
          applyGuildState({
            ...guildState,
            officerNames: prevOfficers,
            officerCount: prevOfficers.length,
          });
        }
      } catch {
        applyGuildState({
          ...guildState,
          officerNames: prevOfficers,
          officerCount: prevOfficers.length,
        });
      } finally {
        officerPostInFlight = false;
        lastFetchAt = performance.now();
      }
    }

    async function requestGuildCommand(command) {
      if (typeof window.fetch !== 'function' || !command) return;
      const token = readToken();
      if (!token) return;
      try {
        const resp = await window.fetch('/world/accounts/guild-ui', {
          method: 'POST',
          headers: {
            Authorization: 'Bearer ' + token,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ action: 'command', command }),
          cache: 'no-store',
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
        });
        if (resp.ok) applyGuildState(await resp.json());
      } catch {}
    }

    let reentrant = false;
    let pointerX = -1;
    let pointerY = -1;
    let pointerOnCanvas = false;
    let cursorForced = false;
    let prevBtnRect = null;
    let nextBtnRect = null;
    let officerBtnRects = [];
    let lastGuildHeader = null;
    let lastScrollBox = null;
    let lastLeaderColOffset = null;
    let lastFooterHeader = null;
    let lastPointerDownAt = -1e9;
    let lastPressAt = -1e9;
    const recentRowNames = [];
    const frameMemberRows = [];
    const offscreenTexts = new WeakMap();
    const offscreenRowNames = new WeakMap();

    const parseRgb = (color) => {
      const s = String(color || '').trim().toLowerCase();
      if (s.startsWith('#')) {
        let hex = s.slice(1);
        if (hex.length === 3) hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
        if (hex.length >= 6) {
          return [
            parseInt(hex.slice(0, 2), 16),
            parseInt(hex.slice(2, 4), 16),
            parseInt(hex.slice(4, 6), 16),
          ];
        }
      }
      const m = /^rgba?\(\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*([0-9.]+)/.exec(s);
      if (m) return [Number(m[1]), Number(m[2]), Number(m[3])];
      return null;
    };
    const isGuildScrollboxColor = (color) => {
      const rgb = parseRgb(color);
      if (!rgb) return false;
      const [r, g, b] = rgb;
      return r <= 48 && g >= 140 && g <= 195 && b >= 140 && b <= 195 && Math.abs(g - b) <= 18;
    };

    const parseFontSize = (font) => {
      const m = /(\d+(?:\.\d+)?)px/.exec(String(font || ''));
      const sz = m ? Number(m[1]) : 14;
      return Number.isFinite(sz) && sz > 0 ? sz : 14;
    };
    const getMatrix = (ctx) => (
      typeof ctx.getTransform === 'function'
        ? ctx.getTransform()
        : { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }
    );
    const transformPt = (m, x, y) => ({
      x: m.a * x + m.c * y + m.e,
      y: m.b * x + m.d * y + m.f,
    });
    const measureBox = (ctx, text, x, y, fontSize) => {
      const m = getMatrix(ctx);
      const scaleX = Math.max(0.01, Math.hypot(m.a, m.b));
      const scaleY = Math.max(0.01, Math.hypot(m.c, m.d));
      const metrics = typeof ctx.measureText === 'function' ? ctx.measureText(text) : null;
      const width = Number.isFinite(metrics?.width) ? metrics.width : text.length * fontSize * 0.6;
      let leftLocal = x;
      if (ctx.textAlign === 'center') leftLocal = x - width / 2;
      else if (ctx.textAlign === 'right' || ctx.textAlign === 'end') leftLocal = x - width;
      const rightLocal = leftLocal + width;
      const ascent = Number.isFinite(metrics?.actualBoundingBoxAscent) && metrics.actualBoundingBoxAscent > 0
        ? metrics.actualBoundingBoxAscent
        : fontSize * 0.75;
      const descent = Number.isFinite(metrics?.actualBoundingBoxDescent) && metrics.actualBoundingBoxDescent >= 0
        ? metrics.actualBoundingBoxDescent
        : fontSize * 0.25;
      let topLocal = y - ascent;
      let bottomLocal = y + descent;
      if (ctx.textBaseline === 'top' || ctx.textBaseline === 'hanging') {
        topLocal = y;
        bottomLocal = y + ascent + descent;
      } else if (ctx.textBaseline === 'middle') {
        const half = (ascent + descent) / 2;
        topLocal = y - half;
        bottomLocal = y + half;
      } else if (ctx.textBaseline === 'bottom') {
        topLocal = y - ascent - descent;
        bottomLocal = y;
      }
      const p0 = transformPt(m, leftLocal, topLocal);
      const p1 = transformPt(m, rightLocal, bottomLocal);
      const left = Math.min(p0.x, p1.x);
      const right = Math.max(p0.x, p1.x);
      const top = Math.min(p0.y, p1.y);
      const bottom = Math.max(p0.y, p1.y);
      return {
        left, top, right, bottom,
        width: right - left,
        height: bottom - top,
        cx: (left + right) / 2,
        cy: (top + bottom) / 2,
        scaleX, scaleY,
      };
    };

    const drawRoundedPath = (ctx, x, y, w, h, r) => {
      const radius = Math.max(0, Math.min(r, w / 2, h / 2));
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') {
        ctx.roundRect(x, y, w, h, radius);
      } else {
        ctx.moveTo(x + radius, y);
        ctx.lineTo(x + w - radius, y);
        ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
        ctx.lineTo(x + w, y + h - radius);
        ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
        ctx.lineTo(x + radius, y + h);
        ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
        ctx.lineTo(x, y + radius);
        ctx.quadraticCurveTo(x, y, x + radius, y);
        ctx.closePath();
      }
    };

    const recordRowName = (list, text, cy, right, now) => {
      const lower = text.toLowerCase();
      const isOfficer = officerNameSet.has(lower) && lower !== leaderNameLower;
      const isLeader = Boolean(leaderNameLower) && lower === leaderNameLower;
      if (!isOfficer && !isLeader) return;
      list.push({ isOfficer, isLeader, cy, right, time: now });
      if (list.length > 64) list.shift();
    };

    const recordMainMemberRow = (text, box, now) => {
      if (!guildState.inGuild || !lastGuildHeader || now - lastGuildHeader.time > 80) return;
      const lower = text.toLowerCase();
      const canonical = memberNameMap.get(lower);
      if (!canonical) return;
      if (box.cy <= lastGuildHeader.cy + 4) return;
      if (box.left >= lastGuildHeader.cx - 8) return;
      if (lastScrollBox && now - lastScrollBox.time <= 80) {
        if (box.left < lastScrollBox.left - 4 || box.left > lastScrollBox.left + lastScrollBox.width * 0.55) return;
        if (box.bottom < lastScrollBox.top - 4 || box.top > lastScrollBox.bottom + 4) return;
      }
      const isLeader = Boolean(leaderNameLower) && lower === leaderNameLower;
      const isOfficer = !isLeader && officerNameSet.has(lower);
      if (isLeader || isOfficer) {
        recentRowNames.push({ isOfficer, isLeader, cy: box.cy, right: box.right, time: now });
        if (recentRowNames.length > 64) recentRowNames.shift();
      }
      for (let i = frameMemberRows.length - 1; i >= 0; --i) {
        if (frameMemberRows[i].lower === lower && Math.abs(frameMemberRows[i].cy - box.cy) < 10) {
          frameMemberRows[i].cy = box.cy;
          frameMemberRows[i].time = now;
          return;
        }
      }
      frameMemberRows.push({
        name: canonical,
        lower,
        cy: box.cy,
        height: box.height,
        isLeader,
        isOfficer,
        time: now,
      });
    };

    const isRowOfficer = (list, cy, fontSize, now) => {
      if (!guildState.inGuild) return false;
      if (guildState.page > 0 && officerNameSet.size > 0) return true;
      if (officerNameSet.size === 0) return false;
      const tol = Math.max(12, fontSize * 1.35);
      let best = null;
      let bestDist = Infinity;
      for (let i = list.length - 1; i >= 0; --i) {
        const entry = list[i];
        if (now - entry.time > 60) break;
        const dist = Math.abs(entry.cy - cy);
        if (dist <= tol && dist < bestDist) {
          best = entry;
          bestDist = dist;
        }
      }
      if (best) return best.isOfficer && !best.isLeader;
      return false;
    };

    const drawOfficerToggleButtons = (ctx, leaveBox, now) => {
      officerBtnRects = [];
      if (!guildState.inGuild || !guildState.isLeader || !lastGuildHeader || frameMemberRows.length === 0) {
        return false;
      }
      const alpha = Number.isFinite(ctx.globalAlpha) ? Math.max(0, Math.min(1, ctx.globalAlpha)) : 1;
      if (alpha <= 0.05) return false;

      const u = Math.max(0.45, lastGuildHeader.fontSize / 16);
      const scrollValid = lastScrollBox && now - lastScrollBox.time <= 80 &&
        lastScrollBox.top >= lastGuildHeader.cy && lastScrollBox.bottom <= leaveBox.top + 8 * u;
      const clipLeft = scrollValid ? lastScrollBox.left : 0;
      const clipTop = scrollValid ? lastScrollBox.top : lastGuildHeader.cy + 11 * u;
      const clipRight = scrollValid ? lastScrollBox.right : ctx.canvas.width;
      const clipBottom = scrollValid ? lastScrollBox.bottom : leaveBox.top - 10 * u;
      if (clipBottom <= clipTop + 10) return false;

      const colCx = lastLeaderColOffset !== null
        ? lastGuildHeader.cx + lastLeaderColOffset
        : scrollValid
          ? lastScrollBox.left + lastScrollBox.width * 0.672
          : lastGuildHeader.cx + 60 * u;
      const label = officerButtonLabelByLang.get(activeGuildLang) || 'Officer';
      const labelSize = Math.max(9, Math.round(11 * u));
      const btnH = Math.max(13, Math.round(16 * u));
      const borderW = Math.max(2, 2.8 * u);
      const btnR = Math.max(2.5, 3 * u);
      const rects = [];
      let anyHovered = false;

      reentrant = true;
      try {
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = alpha;
        ctx.beginPath();
        ctx.rect(clipLeft, clipTop, clipRight - clipLeft, clipBottom - clipTop);
        ctx.clip();

        ctx.font = `700 ${labelSize}px Game, Ubuntu, Microsoft YaHei, sans-serif`;
        const textW = ctx.measureText(label).width;
        const btnW = Math.max(Math.round(36 * u), Math.ceil(textW + 12 * u));

        for (let i = 0; i < frameMemberRows.length; ++i) {
          const row = frameMemberRows[i];
          if (row.isLeader || now - row.time > 80) continue;
          const left = colCx - btnW / 2;
          const top = row.cy - btnH / 2;
          const right = left + btnW;
          const bottom = top + btnH;
          if (bottom <= clipTop + 2 || top >= clipBottom - 2) continue;

          const hitTop = Math.max(top, clipTop);
          const hitBottom = Math.min(bottom, clipBottom);
          const canToggle = row.isOfficer || guildState.officerCount < guildState.maxOfficers;
          const hovered = pointerOnCanvas && canToggle &&
            pointerX >= left - borderW * 0.5 && pointerX <= right + borderW * 0.5 &&
            pointerY >= hitTop && pointerY <= hitBottom;
          if (hovered) anyHovered = true;

          const fill = row.isOfficer
            ? (hovered ? '#f2ca52' : '#e3b536')
            : canToggle
              ? (hovered ? '#66999e' : '#4f7d82')
              : '#415f62';
          const border = row.isOfficer
            ? '#ae8822'
            : canToggle
              ? '#395e62'
              : '#2f4749';

          // Native florr.io button order: stroke BEFORE fill for crisp thin outer border.
          drawRoundedPath(ctx, left, top, btnW, btnH, btnR);
          ctx.lineWidth = borderW;
          ctx.lineJoin = 'round';
          ctx.strokeStyle = border;
          ctx.stroke();
          ctx.fillStyle = fill;
          ctx.fill();

          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.lineJoin = 'round';
          ctx.miterLimit = 2;
          ctx.lineWidth = Math.max(1.4, labelSize * 0.18);
          ctx.strokeStyle = '#000000';
          ctx.fillStyle = row.isOfficer ? '#ffffff' : canToggle ? '#d8eeee' : '#9ab0b0';
          ctx.strokeText(label, colCx, row.cy + 0.5 * u);
          ctx.fillText(label, colCx, row.cy + 0.5 * u);

          rects.push({
            name: row.name,
            isOfficer: row.isOfficer,
            enabled: canToggle,
            left,
            top: hitTop,
            right,
            bottom: hitBottom,
            time: now,
          });
        }
        ctx.restore();
      } finally {
        reentrant = false;
      }
      officerBtnRects = rects;
      return anyHovered;
    };

    const drawPagerControls = (ctx, centerX, anchorCy, fontSize, now, leaveLeft = Infinity) => {
      if (!guildState.inGuild || guildState.pageCount <= 1) {
        prevBtnRect = null;
        nextBtnRect = null;
        return false;
      }
      const alpha = Number.isFinite(ctx.globalAlpha) ? Math.max(0, Math.min(1, ctx.globalAlpha)) : 1;
      if (alpha <= 0.01) return false;
      const u = Math.max(0.45, fontSize / 16);
      const btnW = 25 * u;
      const btnH = 22 * u;
      const btnR = 4 * u;
      const gap = 6 * u;
      const pageLabel = `${guildState.page + 1}/${guildState.pageCount}`;
      let anyHovered = false;

      reentrant = true;
      try {
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = alpha;
        const labelSize = Math.max(10, 13 * u);
        ctx.font = `700 ${labelSize}px Game, Ubuntu, Microsoft YaHei, sans-serif`;
        const labelW = ctx.measureText(pageLabel).width;

        const totalW = btnW + gap + labelW + gap + btnW;
        let leftStart = centerX - totalW / 2;
        if (Number.isFinite(leaveLeft)) {
          const maxRight = leaveLeft - 28 * u;
          if (leftStart + totalW > maxRight) {
            leftStart = maxRight - totalW;
          }
        }
        const top = anchorCy - btnH / 2;
        const prevLeft = leftStart;
        const textCx = prevLeft + btnW + gap + labelW / 2;
        const nextLeft = prevLeft + btnW + gap + labelW + gap;

        const canPrev = guildState.page > 0;
        const canNext = guildState.page + 1 < guildState.pageCount;

        prevBtnRect = {
          left: prevLeft,
          top,
          right: prevLeft + btnW,
          bottom: top + btnH,
          enabled: canPrev,
          time: now,
        };
        nextBtnRect = {
          left: nextLeft,
          top,
          right: nextLeft + btnW,
          bottom: top + btnH,
          enabled: canNext,
          time: now,
        };

        const overPrev = pointerOnCanvas && canPrev &&
          pointerX >= prevBtnRect.left && pointerX <= prevBtnRect.right &&
          pointerY >= prevBtnRect.top && pointerY <= prevBtnRect.bottom;
        const overNext = pointerOnCanvas && canNext &&
          pointerX >= nextBtnRect.left && pointerX <= nextBtnRect.right &&
          pointerY >= nextBtnRect.top && pointerY <= nextBtnRect.bottom;
        anyHovered = overPrev || overNext;

        const drawBtn = (rect, glyph, enabled, hovered) => {
          drawRoundedPath(ctx, rect.left, rect.top, btnW, btnH, btnR);
          ctx.lineWidth = Math.max(2, 3 * u);
          ctx.lineJoin = 'round';
          ctx.strokeStyle = !enabled ? '#38585a' : '#3d8f94';
          ctx.stroke();
          ctx.fillStyle = !enabled ? '#4e777a' : hovered ? '#6fd6dc' : '#58c4ca';
          ctx.fill();

          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.lineJoin = 'round';
          ctx.lineWidth = Math.max(1.5, labelSize * 0.2);
          ctx.strokeStyle = '#000000';
          ctx.fillStyle = enabled ? '#ffffff' : '#b8cccc';
          const cx = rect.left + btnW / 2;
          const cy = rect.top + btnH / 2 + 0.5 * u;
          ctx.strokeText(glyph, cx, cy);
          ctx.fillText(glyph, cx, cy);
        };

        drawBtn(prevBtnRect, '◀', canPrev, overPrev);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round';
        ctx.lineWidth = Math.max(1.5, labelSize * 0.2);
        ctx.strokeStyle = '#000000';
        ctx.fillStyle = '#ffffff';
        ctx.strokeText(pageLabel, textCx, anchorCy + 0.5 * u);
        ctx.fillText(pageLabel, textCx, anchorCy + 0.5 * u);
        drawBtn(nextBtnRect, '▶', canNext, overNext);
        ctx.restore();
      } finally {
        reentrant = false;
      }
      return anyHovered;
    };

    const maybeDrawGuildOverlays = (ctx, leaveBox, now) => {
      if (!guildState.inGuild || !lastGuildHeader || now - lastGuildHeader.time > 100) return;
      if (lastFooterHeader === lastGuildHeader) return;
      const u = Math.max(0.45, lastGuildHeader.fontSize / 16);
      if (leaveBox.cy <= lastGuildHeader.cy + 80 * u) return;
      if (leaveBox.left <= lastGuildHeader.cx + 20 * u) return;
      if (leaveBox.right > lastGuildHeader.cx + 380 * u) return;
      lastFooterHeader = lastGuildHeader;
      const overOfficer = drawOfficerToggleButtons(ctx, leaveBox, now);
      const overPager = drawPagerControls(ctx, lastGuildHeader.cx, leaveBox.cy, lastGuildHeader.fontSize, now, leaveBox.left);
      if (ctx.canvas?.style) {
        if (overOfficer || overPager) {
          ctx.canvas.style.cursor = 'pointer';
          cursorForced = true;
        } else if (cursorForced) {
          if (ctx.canvas.style.cursor === 'pointer') ctx.canvas.style.cursor = 'default';
          cursorForced = false;
        }
      }
    };

    const drawStyledReplacement = (ctx, text, box, font, fillStyle, strokeStyle, lineWidth, align = 'left') => {
      reentrant = true;
      try {
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        const fontSize = Math.max(9, box.height * 0.92);
        const family = font && font.includes('px') ? font.slice(font.indexOf('px') + 2).trim() : 'Game, Ubuntu, Microsoft YaHei, sans-serif';
        ctx.font = `700 ${fontSize}px ${family || 'Game, Ubuntu, Microsoft YaHei, sans-serif'}`;
        ctx.textAlign = align;
        ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round';
        ctx.miterLimit = 2;
        const drawX = align === 'center' ? box.cx : box.left;
        const drawY = box.cy;
        ctx.lineWidth = Number.isFinite(lineWidth) && lineWidth > 0
          ? lineWidth
          : Math.max(1.5, fontSize * 0.22);
        ctx.strokeStyle = strokeStyle || '#000000';
        ctx.strokeText(text, drawX, drawY);
        ctx.fillStyle = fillStyle || '#ffffff';
        ctx.fillText(text, drawX, drawY);
        const newWidth = ctx.measureText(text).width;
        ctx.restore();
        return {
          right: align === 'center' ? box.cx + newWidth / 2 : box.left + newWidth,
          fontSize,
        };
      } finally {
        reentrant = false;
      }
    };

    const resolveMainTextReplacement = (ctx, trimmed, x, y, now) => {
      const fontSize = parseFontSize(ctx.font);
      const box = measureBox(ctx, trimmed, x, y, fontSize);
      const headerMatch = matchMembersHeader(trimmed);
      if (headerMatch) {
        activeGuildLang = headerMatch.lang;
        void refreshGuildState();
        if (guildState.inGuild && guildState.totalMembers > 0) {
          const replacement = headerMatch.format(guildState.totalMembers, guildState.maxMembers);
          const replacedBox = measureBox(ctx, replacement, x, y, fontSize);
          return { text: replacement, headerCx: replacedBox.cx, headerCy: replacedBox.cy, fontSize: fontSize * box.scaleY };
        }
        return null;
      }
      if (leaveButtonLabels.has(trimmed)) {
        return { text: null, leaveBox: box };
      }
      if (guildState.inGuild) {
        recordMainMemberRow(trimmed, box, now);
        const suffix = matchLeaderSuffix(trimmed);
        if (suffix) {
          activeGuildLang = suffix.lang;
          const isOfficer = suffix.prefix.length > 0
            ? (officerNameSet.has(suffix.prefix.toLowerCase()) && suffix.prefix.toLowerCase() !== leaderNameLower)
            : isRowOfficer(recentRowNames, box.cy, fontSize * box.scaleY, now);
          if (!isOfficer && lastGuildHeader && now - lastGuildHeader.time <= 80) {
            lastLeaderColOffset = box.cx - lastGuildHeader.cx;
          }
          if (isOfficer) {
            if (guildState.isLeader && suffix.prefix.length === 0) {
              return { skip: true };
            }
            return {
              text: suffix.prefix.length > 0
                ? trimmed.slice(0, trimmed.length - suffix.leaderLabel.length) + suffix.officerLabel
                : suffix.officerLabel,
            };
          }
        }
      }
      return null;
    };

    const patchContext = (proto) => {
      if (!proto) return;
      const origFillText = proto.fillText;
      const origStrokeText = proto.strokeText;
      const origClearRect = proto.clearRect;
      const origBeginPath = proto.beginPath;
      const origMoveTo = proto.moveTo;
      const origLineTo = proto.lineTo;
      const origRect = proto.rect;
      const origRoundRect = proto.roundRect;
      const origFillRect = proto.fillRect;
      const origFill = proto.fill;

      let pMinX = Infinity, pMinY = Infinity, pMaxX = -Infinity, pMaxY = -Infinity, pCanvas = null;
      const resetPath = (canvas) => {
        pMinX = Infinity; pMinY = Infinity; pMaxX = -Infinity; pMaxY = -Infinity; pCanvas = canvas;
      };
      const addPt = (ctx, x, y) => {
        const pt = transformPt(getMatrix(ctx), x, y);
        if (pt.x < pMinX) pMinX = pt.x;
        if (pt.x > pMaxX) pMaxX = pt.x;
        if (pt.y < pMinY) pMinY = pt.y;
        if (pt.y > pMaxY) pMaxY = pt.y;
      };
      const maybeRecordScrollBox = (ctx, left, top, right, bottom) => {
        const w = right - left;
        const h = bottom - top;
        if (w < 180 || h < 100) return;
        const fill = typeof ctx.fillStyle === 'string' ? ctx.fillStyle : '';
        if (isGuildScrollboxColor(fill)) {
          lastScrollBox = { left, top, right, bottom, width: w, height: h, time: performance.now() };
        }
      };

      if (typeof origBeginPath === 'function') {
        proto.beginPath = function () {
          if (!reentrant && this.canvas?.id === 'canvas') resetPath(this.canvas);
          return origBeginPath.call(this);
        };
      }
      if (typeof origMoveTo === 'function') {
        proto.moveTo = function (x, y) {
          if (!reentrant && this.canvas?.id === 'canvas') addPt(this, x, y);
          return origMoveTo.call(this, x, y);
        };
      }
      if (typeof origLineTo === 'function') {
        proto.lineTo = function (x, y) {
          if (!reentrant && this.canvas?.id === 'canvas') addPt(this, x, y);
          return origLineTo.call(this, x, y);
        };
      }
      if (typeof origRect === 'function') {
        proto.rect = function (x, y, w, h) {
          if (!reentrant && this.canvas?.id === 'canvas') {
            pCanvas = this.canvas;
            addPt(this, x, y);
            addPt(this, x + w, y + h);
          }
          return origRect.call(this, x, y, w, h);
        };
      }
      if (typeof origRoundRect === 'function') {
        proto.roundRect = function (x, y, w, h, radii) {
          if (!reentrant && this.canvas?.id === 'canvas') {
            pCanvas = this.canvas;
            addPt(this, x, y);
            addPt(this, x + w, y + h);
          }
          return origRoundRect.call(this, x, y, w, h, radii);
        };
      }
      if (typeof origFillRect === 'function') {
        proto.fillRect = function (x, y, w, h) {
          const res = origFillRect.call(this, x, y, w, h);
          if (!reentrant && this.canvas?.id === 'canvas') {
            const m = getMatrix(this);
            const p0 = transformPt(m, x, y);
            const p1 = transformPt(m, x + w, y + h);
            maybeRecordScrollBox(this, Math.min(p0.x, p1.x), Math.min(p0.y, p1.y), Math.max(p0.x, p1.x), Math.max(p0.y, p1.y));
          }
          return res;
        };
      }
      if (typeof origFill === 'function') {
        proto.fill = function (...args) {
          const res = origFill.apply(this, args);
          const usesCurrentPath = args.length === 0 || typeof args[0] === 'string';
          if (!reentrant && usesCurrentPath && this.canvas?.id === 'canvas' &&
              pCanvas === this.canvas && Number.isFinite(pMinX) && pMaxX > pMinX && pMaxY > pMinY) {
            maybeRecordScrollBox(this, pMinX, pMinY, pMaxX, pMaxY);
          }
          return res;
        };
      }

      const wrapText = (origFn, isFill) => function (rawText, x, y, ...rest) {
        if (reentrant || !this.canvas) return origFn.call(this, rawText, x, y, ...rest);
        const trimmed = String(rawText ?? '').trim();
        if (!trimmed) return origFn.call(this, rawText, x, y, ...rest);
        const now = performance.now();

        if (this.canvas.id === 'canvas') {
          const resolved = resolveMainTextReplacement(this, trimmed, x, y, now);
          if (resolved?.skip) return;
          const textToDraw = resolved && resolved.text !== null && resolved.text !== undefined ? resolved.text : rawText;
          const res = origFn.call(this, textToDraw, x, y, ...rest);
          if (isFill && resolved?.headerCx !== undefined) {
            lastGuildHeader = { cx: resolved.headerCx, cy: resolved.headerCy, fontSize: resolved.fontSize, time: now };
            frameMemberRows.length = 0;
          } else if (isFill && resolved?.leaveBox) {
            maybeDrawGuildOverlays(this, resolved.leaveBox, now);
          }
          return res;
        }

        // Offscreen canvas path (handles both per-string sprite caches and panel offscreens).
        const fontSize = parseFontSize(this.font);
        const box = measureBox(this, trimmed, x, y, fontSize);
        const isSmallCache = this.canvas.width <= 320 && this.canvas.height <= 80;
        const headerMatch = matchMembersHeader(trimmed);
        const suffix = matchLeaderSuffix(trimmed);
        const isLeaveButton = leaveButtonLabels.has(trimmed);

        if (!isSmallCache && guildState.inGuild) {
          let rowList = offscreenRowNames.get(this.canvas);
          if (!rowList) {
            rowList = [];
            offscreenRowNames.set(this.canvas, rowList);
          }
          recordRowName(rowList, trimmed, box.cy, box.right, now);
          if (suffix) {
            if (suffix.prefix.length > 0) {
              const pLower = suffix.prefix.toLowerCase();
              if (officerNameSet.has(pLower) && pLower !== leaderNameLower) {
                return origFn.call(
                  this,
                  trimmed.slice(0, trimmed.length - suffix.leaderLabel.length) + suffix.officerLabel,
                  x, y, ...rest,
                );
              }
            } else if (isRowOfficer(rowList, box.cy, fontSize * box.scaleY, now)) {
              if (guildState.isLeader) return;
              return origFn.call(this, suffix.officerLabel, x, y, ...rest);
            }
          }
        }

        const res = origFn.call(this, rawText, x, y, ...rest);
        if (!isFill) return res;

        const lower = trimmed.toLowerCase();
        const isShortLabel = isSmallCache && trimmed.length >= 1 && trimmed.length <= 32;
        const isRowName = guildState.inGuild && memberNameMap.has(lower);
        if (headerMatch || suffix || isLeaveButton || isRowName || isShortLabel) {
          let list = offscreenTexts.get(this.canvas);
          if (!list) {
            list = [];
            offscreenTexts.set(this.canvas, list);
          }
          if (isSmallCache) list.length = 0;
          list.push({
            kind: headerMatch
              ? 'members-header'
              : suffix
                ? 'leader-badge'
                : isLeaveButton
                  ? 'leave-button'
                  : 'text',
            text: trimmed,
            lower,
            headerMatch,
            suffix,
            font: this.font,
            fillStyle: typeof this.fillStyle === 'string' ? this.fillStyle : '#ffffff',
            strokeStyle: typeof this.strokeStyle === 'string' ? this.strokeStyle : '#000000',
            lineWidth: this.lineWidth,
            left: box.left,
            top: box.top,
            right: box.right,
            bottom: box.bottom,
            cx: box.cx,
            cy: box.cy,
            fontSize,
            scaleX: box.scaleX,
            scaleY: box.scaleY,
          });
          if (list.length > 96) list.shift();
        }
        return res;
      };

      if (typeof origFillText === 'function') proto.fillText = wrapText(origFillText, true);
      if (typeof origStrokeText === 'function') proto.strokeText = wrapText(origStrokeText, false);
      if (typeof origClearRect === 'function') {
        proto.clearRect = function (x, y, w, h) {
          const res = origClearRect.call(this, x, y, w, h);
          if (reentrant || !this.canvas) return res;
          if (this.canvas.id === 'canvas') {
            if (w >= this.canvas.width * 0.9 && h >= this.canvas.height * 0.9) {
              recentRowNames.length = 0;
              frameMemberRows.length = 0;
              lastGuildHeader = null;
            }
          } else if (w >= this.canvas.width * 0.9 && h >= this.canvas.height * 0.9) {
            offscreenTexts.delete(this.canvas);
            offscreenRowNames.delete(this.canvas);
          }
          return res;
        };
      }
    };

    patchContext(CanvasRenderingContext2D.prototype);
    if (typeof OffscreenCanvasRenderingContext2D !== 'undefined') {
      patchContext(OffscreenCanvasRenderingContext2D.prototype);
    }

    const origDrawImage = CanvasRenderingContext2D.prototype.drawImage;
    if (typeof origDrawImage === 'function') {
      CanvasRenderingContext2D.prototype.drawImage = function (...args) {
        if (reentrant || this.canvas?.id !== 'canvas') return origDrawImage.apply(this, args);
        const source = args[0];
        const entries = source ? offscreenTexts.get(source) : undefined;
        if (!entries || entries.length === 0) return origDrawImage.apply(this, args);

        const srcW = Number(source.width) || 0;
        const srcH = Number(source.height) || 0;
        if (srcW <= 0 || srcH <= 0) return origDrawImage.apply(this, args);

        let sx = 0, sy = 0, sw = srcW, sh = srcH, dx, dy, dw, dh;
        if (args.length === 3) {
          dx = args[1]; dy = args[2]; dw = srcW; dh = srcH;
        } else if (args.length === 5) {
          dx = args[1]; dy = args[2]; dw = args[3]; dh = args[4];
        } else if (args.length >= 9) {
          sx = args[1]; sy = args[2]; sw = args[3]; sh = args[4];
          dx = args[5]; dy = args[6]; dw = args[7]; dh = args[8];
        } else {
          return origDrawImage.apply(this, args);
        }
        if (!(sw > 0 && sh > 0 && dw > 0 && dh > 0)) return origDrawImage.apply(this, args);

        const m = getMatrix(this);
        const rx = dw / sw;
        const ry = dh / sh;
        const now = performance.now();
        const mapBox = (entry) => {
          const p0 = transformPt(m, dx + (entry.left - sx) * rx, dy + (entry.top - sy) * ry);
          const p1 = transformPt(m, dx + (entry.right - sx) * rx, dy + (entry.bottom - sy) * ry);
          const left = Math.min(p0.x, p1.x);
          const right = Math.max(p0.x, p1.x);
          const top = Math.min(p0.y, p1.y);
          const bottom = Math.max(p0.y, p1.y);
          return { left, top, right, bottom, width: right - left, height: bottom - top, cx: (left + right) / 2, cy: (top + bottom) / 2 };
        };

        const matched = entries.filter(
          (e) => e.cx >= sx - 4 && e.cx <= sx + sw + 4 && e.cy >= sy - 4 && e.cy <= sy + sh + 4,
        );
        if (matched.length === 1) {
          const entry = matched[0];
          const box = mapBox(entry);
          if (entry.kind === 'text') {
            if (guildState.inGuild && memberNameMap.has(entry.lower)) {
              recordMainMemberRow(entry.text, box, now);
            }
            return origDrawImage.apply(this, args);
          }
          if (entry.kind === 'members-header') {
            activeGuildLang = entry.headerMatch.lang;
            void refreshGuildState();
            if (guildState.inGuild && guildState.totalMembers > 0) {
              const replacement = entry.headerMatch.format(guildState.totalMembers, guildState.maxMembers);
              const drawn = drawStyledReplacement(
                this, replacement, box, entry.font, entry.fillStyle, entry.strokeStyle, 0, 'center',
              );
              lastGuildHeader = { cx: box.cx, cy: box.cy, fontSize: drawn.fontSize, time: now };
              frameMemberRows.length = 0;
              return;
            }
            return origDrawImage.apply(this, args);
          }
          if (entry.kind === 'leave-button') {
            const res = origDrawImage.apply(this, args);
            maybeDrawGuildOverlays(this, box, now);
            return res;
          }
          if (entry.kind === 'leader-badge' && guildState.inGuild) {
            activeGuildLang = entry.suffix.lang;
            const isOfficer = entry.suffix.prefix.length > 0
              ? (officerNameSet.has(entry.suffix.prefix.toLowerCase()) &&
                 entry.suffix.prefix.toLowerCase() !== leaderNameLower)
              : isRowOfficer(recentRowNames, box.cy, box.height, now);
            if (!isOfficer && lastGuildHeader && now - lastGuildHeader.time <= 80) {
              lastLeaderColOffset = box.cx - lastGuildHeader.cx;
            }
            if (isOfficer) {
              if (guildState.isLeader && entry.suffix.prefix.length === 0) {
                return;
              }
              const replacement = entry.suffix.prefix.length > 0
                ? entry.text.slice(0, entry.text.length - entry.suffix.leaderLabel.length) + entry.suffix.officerLabel
                : entry.suffix.officerLabel;
              drawStyledReplacement(
                this, replacement, box, entry.font, entry.fillStyle, entry.strokeStyle, 0, 'left',
              );
              return;
            }
          }
        } else {
          const res = origDrawImage.apply(this, args);
          for (let i = 0; i < matched.length; ++i) {
            if (matched[i].kind === 'text') {
              if (guildState.inGuild && memberNameMap.has(matched[i].lower)) {
                recordMainMemberRow(matched[i].text, mapBox(matched[i]), now);
              }
            } else if (matched[i].kind === 'leave-button') {
              maybeDrawGuildOverlays(this, mapBox(matched[i]), now);
            }
          }
          return res;
        }
        return origDrawImage.apply(this, args);
      };
    }

    const eventToPoint = (event) => {
      const canvas = document.getElementById('canvas');
      if (!canvas) return null;
      const touch = event.changedTouches?.[0] ?? event.touches?.[0];
      const clientX = event.clientX ?? touch?.clientX;
      const clientY = event.clientY ?? touch?.clientY;
      if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) return null;
      const rect = typeof canvas.getBoundingClientRect === 'function' ? canvas.getBoundingClientRect() : null;
      if (!rect || !rect.width || !rect.height) return null;
      return {
        canvas,
        x: (clientX - rect.left) * canvas.width / rect.width,
        y: (clientY - rect.top) * canvas.height / rect.height,
      };
    };

    const hitBtn = (rect, x, y, touch) => {
      if (!rect || performance.now() - rect.time > 500) return false;
      const pad = touch ? 6 : 2;
      return x >= rect.left - pad && x <= rect.right + pad &&
        y >= rect.top - pad && y <= rect.bottom + pad;
    };

    const handleMove = (event) => {
      const pt = eventToPoint(event);
      if (!pt) {
        pointerOnCanvas = false;
        return;
      }
      pointerOnCanvas = true;
      pointerX = pt.x;
      pointerY = pt.y;
    };

    const handlePress = (event) => {
      const pt = eventToPoint(event);
      if (!pt) return;
      const touch = event.type === 'touchstart' || event.type === 'touchend' || event.pointerType === 'touch';
      const hitPrev = hitBtn(prevBtnRect, pt.x, pt.y, touch);
      const hitNext = !hitPrev && hitBtn(nextBtnRect, pt.x, pt.y, touch);
      let hitOfficer = null;
      if (!hitPrev && !hitNext && officerBtnRects.length > 0) {
        for (let i = 0; i < officerBtnRects.length; ++i) {
          if (hitBtn(officerBtnRects[i], pt.x, pt.y, touch)) {
            hitOfficer = officerBtnRects[i];
            break;
          }
        }
      }
      if (!hitPrev && !hitNext && !hitOfficer) return;
      const now = performance.now();
      let shouldTrigger = false;
      if (event.type === 'pointerdown') {
        lastPointerDownAt = now;
        shouldTrigger = now - lastPressAt > 25;
      } else if (event.type === 'touchstart' || event.type === 'mousedown') {
        shouldTrigger = now - lastPointerDownAt > 80 && now - lastPressAt > 25;
      }
      if (shouldTrigger) {
        lastPressAt = now;
        if (hitPrev && prevBtnRect?.enabled) void requestGuildPage(guildState.page - 1);
        else if (hitNext && nextBtnRect?.enabled) void requestGuildPage(guildState.page + 1);
        else if (hitOfficer && hitOfficer.enabled) void requestSetOfficer(hitOfficer.name, !hitOfficer.isOfficer);
      }
      if (typeof event.preventDefault === 'function') event.preventDefault();
      if (typeof event.stopImmediatePropagation === 'function') event.stopImmediatePropagation();
    };

    const handleSlashKeydown = (event) => {
      if (event.key !== 'Enter' && event.keyCode !== 13) return;
      const target = event.target;
      if (!target || target.className !== 'textInput') return;
      const trimmed = String(target.value || '').trim();
      if (!guildSlashCommandRe.test(trimmed)) return;
      if (typeof event.preventDefault === 'function') event.preventDefault();
      if (typeof event.stopImmediatePropagation === 'function') event.stopImmediatePropagation();
      target.value = '';
      if (typeof target.blur === 'function') target.blur();
      try {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, which: 27, bubbles: true }));
      } catch {}
      void requestGuildCommand(trimmed);
    };

    if (typeof window.addEventListener === 'function') {
      window.addEventListener('pointermove', handleMove, { capture: true, passive: true });
      window.addEventListener('mousemove', handleMove, { capture: true, passive: true });
      window.addEventListener('keydown', handleSlashKeydown, { capture: true, passive: false });
      for (const type of [
        'pointerdown', 'pointerup', 'pointercancel',
        'mousedown', 'mouseup', 'click',
        'touchstart', 'touchend',
      ]) {
        window.addEventListener(type, handlePress, { capture: true, passive: false });
      }
    }

    Object.defineProperty(window, '__worldGuildUi', {
      value: Object.freeze({
        getState: () => ({ ...guildState }),
        refresh: () => refreshGuildState(true),
        setPage: (p) => requestGuildPage(Number(p)),
        setOfficer: (name, promote) => requestSetOfficer(String(name || ''), Boolean(promote)),
        runCommand: (cmd) => requestGuildCommand(String(cmd || '')),
        getPrevRect: () => (prevBtnRect ? { ...prevBtnRect } : null),
        getNextRect: () => (nextBtnRect ? { ...nextBtnRect } : null),
        getOfficerButtons: () => officerBtnRects.map((r) => ({ ...r })),
      }),
      configurable: false,
    });
  }
  installGuildUiEnhancer();
  const corruptionDescriptions = Object.freeze({
    'i18n/zh_CN/petals.txt': '仅唯一（Unique）稀有度可腐化周围花朵并允许之间互相 PvP；其他稀有度不可开启 PvP。',
    'i18n/zh_TW/petals.txt': '僅唯一（Unique）稀有度可腐化周圍花朵並允許之間互相 PvP；其他稀有度不可開啟 PvP。',
    'i18n/en_US/petals.txt': 'Only Unique rarity corrupts nearby flowers and enables mutual PvP; other rarities do not enable PvP.',
    'i18n/ja_JP/petals.txt': 'ユニーク（Unique）レア度のみ周囲の花を汚染し相互PvPを有効にします。他のレア度ではPvPは有効になりません。',
    'i18n/pt_BR/petals.txt': 'Apenas a raridade Unique corrompe flores próximas e habilita PvP mútuo; outras raridades não habilitam PvP.',
    'i18n/ru_RU/petals.txt': 'Только уникальная (Unique) редкость оскверняет ближайшие цветы и включает взаимный PvP; остальные редкости PvP не включают.',
    'i18n/vi_VN/petals.txt': 'Chỉ độ hiếm Unique mới làm tha hóa các bông hoa xung quanh và bật PvP lẫn nhau; các độ hiếm khác không bật PvP.',
  });
  function encodeUtf8(text) {
    const out = [];
    for (let i = 0; i < text.length; ++i) {
      const code = text.codePointAt(i);
      if (code > 0xffff) ++i;
      if (code < 0x80) {
        out.push(code);
      } else if (code < 0x800) {
        out.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
      } else if (code < 0x10000) {
        out.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
      } else {
        out.push(
          0xf0 | (code >> 18),
          0x80 | ((code >> 12) & 0x3f),
          0x80 | ((code >> 6) & 0x3f),
          0x80 | (code & 0x3f),
        );
      }
    }
    return new Uint8Array(out);
  }
  function findSubarray(haystack, needle) {
    outer: for (let i = 0; i <= haystack.length - needle.length; ++i) {
      for (let j = 0; j < needle.length; ++j) {
        if (haystack[i + j] !== needle[j]) continue outer;
      }
      return i;
    }
    return -1;
  }
  // Build 52618cae. Embedded assets live in a 272-entry table at 4418320 with
  // 16-byte records { pathPtr, pathLen, contentPtr, contentLen }. Update the
  // corruption petal description before static constructors (Of) parse i18n,
  // and point Corruption's tooltip vtable slot (4537632: f2612, table 16682) to
  // f1729 (table 1863, calls base f558 only) to drop its unused attribute lines.
  function patchCorruptionDescriptions() {
    if (!runtime.HEAPU8 || !runtime.HEAPU32) return;
    const corruptionTooltipSlot = 4537632 >>> 2;
    if (runtime.HEAPU32.length > corruptionTooltipSlot &&
        runtime.HEAPU32[corruptionTooltipSlot] === 16682) {
      runtime.HEAPU32[corruptionTooltipSlot] = 1863;
    }
    const allocate = runtime.asm?.Qf;
    if (typeof allocate !== 'function') return;
    const tableStart = 4418320;
    const entryCount = 272;
    if (runtime.HEAPU8.length < tableStart + entryCount * 16) return;
    const key = encodeUtf8('Petals/corruption/Description=');
    for (let index = 0; index < entryCount; ++index) {
      const words = runtime.HEAPU32;
      const bytes = runtime.HEAPU8;
      const entry = (tableStart + index * 16) >>> 2;
      const pathPtr = words[entry];
      const pathLen = words[entry + 1];
      if (!pathPtr || pathLen === 0 || pathLen > 64 || pathPtr + pathLen > bytes.length) continue;
      let assetPath = '';
      for (let i = 0; i < pathLen; ++i) assetPath += String.fromCharCode(bytes[pathPtr + i]);
      const replacementText = corruptionDescriptions[assetPath];
      if (!replacementText) continue;
      const contentPtr = words[entry + 2];
      const contentLen = words[entry + 3];
      if (!contentPtr || !contentLen || contentPtr + contentLen > bytes.length) continue;
      const content = bytes.subarray(contentPtr, contentPtr + contentLen);
      const start = findSubarray(content, key);
      if (start < 0) continue;
      const valueStart = start + key.length;
      let valueEnd = valueStart;
      while (valueEnd < content.length && content[valueEnd] !== 10 && content[valueEnd] !== 13) {
        ++valueEnd;
      }
      const replacement = encodeUtf8(replacementText);
      const updated = new Uint8Array(content.length - (valueEnd - valueStart) + replacement.length);
      updated.set(content.subarray(0, valueStart), 0);
      updated.set(replacement, valueStart);
      updated.set(content.subarray(valueEnd), valueStart + replacement.length);
      const targetPtr = allocate(updated.length);
      if (!targetPtr) continue;
      // Re-read heap views after allocation in case Wasm memory grew.
      runtime.HEAPU8.set(updated, targetPtr);
      runtime.HEAPU32[entry + 2] = targetPtr;
      runtime.HEAPU32[entry + 3] = updated.length;
    }
  }
  window.__worldInstallCatalog?.(runtime);
  const existingPreRun = runtime.preRun;
  runtime.preRun = [
    ...(typeof existingPreRun === 'function'
      ? [existingPreRun]
      : Array.isArray(existingPreRun)
        ? existingPreRun
        : []),
    patchCorruptionDescriptions,
  ];
  // Build 52618cae. The icon's copied type (+18) lags equipment by one frame.
  // Read the same followed player and unlocked row as the native f885 getter.
  function syncPassiveMimics() {
    const { HEAPU8: bytes, HEAPU32: words, HEAPF32: floats } = runtime;
    if (!bytes || !words || !floats || !bytes[5440332] || !words[5440920 >>> 2]) return;
    const view = words[words[5440928 >>> 2] >>> 2];
    const entity = view && words[(view + 12) >>> 2];
    const player = entity && words[(entity + 68) >>> 2];
    if (!player) return;

    // The highest unlocked extra slot is encoded in talent bits 7 through 11.
    const extraSlots = (bytes[player + 33] >> 7) | ((bytes[player + 34] & 15) << 1);
    const rowSize = 5 + (32 - Math.clz32(extraSlots));
    const equipment = player + 52;
    const count = words[5189044 >>> 2];
    let widget = words[5189052 >>> 2];
    for (let index = 0; index < count; ++index, widget += 384) {
      if (bytes[widget] !== 93) continue;
      // f2195 uses the destination slot while the icon is changing rows.
      const slot = words[(widget + (bytes[widget + 376] === 6 ? 328 : 4)) >>> 2];
      if (slot >= rowSize || bytes[equipment + 2 * slot] !== 93) continue;
      const source = bytes[equipment + 2 * (slot === 0 ? rowSize - 1 : slot - 1)];
      // Corruption (80) is passive but cannot be copied.
      if (source && source !== 80 && bytes[5716260 + 40 * source]) {
        // f2237 eases increases but clamps down to the server value immediately.
        // Start passive copies at ready so disabled slots still clamp to zero.
        floats[(widget + 304) >>> 2] = 1;
      }
    }
  }
  const preMainLoop = runtime.preMainLoop;
  runtime.preMainLoop = function (...args) {
    // f665/f3618 read this native Skip flag; f1535 clears it on account reset.
    runtime.HEAPU8[4663825] = 1;
    syncPassiveMimics();
    syncSuperCraftChatEntries();
    return preMainLoop?.apply(this, args);
  };
  const log = [];
  let pendingDiscovery,
    attempts = 0;
  function discoveryStatus(value) {
    const status = window.document?.getElementById('local-network-status');
    if (!status) return;
    status.textContent = value;
    status.hidden = !value;
  }
  function observe(event) {
    const item = Object.freeze({ time: performance.now(), ...event });
    if (log.length < 2048) log.push(item);
    window.__worldObserve?.(item);
  }
  function http(value) {
    const url = new URL(value, local);
    let route;
    if (url.origin === 'https://api.n.m28.io') {
      if (
        /^\/endpoint\/(?:florrio-map-[0-9]-green|latency)\/findEach\/$/.test(url.pathname) ||
        /^\/server\/[a-zA-Z0-9_-]{1,64}\/?$/.test(url.pathname)
      ) {
        route = '/world/discovery' + url.pathname + url.search;
      }
    }
    const result = route ? new URL(route, local).href : value;
    if (route && !route.includes('/endpoint/latency/')) {
      attempts = pendingDiscovery === route ? attempts + 1 : 1;
      pendingDiscovery = route;
      if (attempts >= 2) discoveryStatus('Local world connection unavailable. Retrying discovery…');
    }
    observe({ kind: 'http', original: value, mapped: result });
    return result;
  }
  function socket(value) {
    const url = new URL(value);
    let id;
    if (
      ['ws:', 'wss:'].includes(url.protocol) &&
      url.pathname === '/' &&
      !url.search &&
      !url.hash &&
      !url.username &&
      !url.password &&
      (!url.port || url.port === '443')
    ) {
      const match = /^([a-zA-Z0-9_-]{1,64})\.s\.m28n\.net$/.exec(url.hostname);
      if (match) id = match[1];
      // The native discovery response supplies ipv4; current f3991 adds :443.
      // This address belongs only to our map-0 fixture, never an official IP.
      if (url.protocol === 'ws:' && url.hostname === '127.0.0.1' && url.port === '443')
        id = 'world-map-0';
    }
    if (!id) {
      observe({ kind: 'socket-rejected', original: value });
      throw new Error(`Unsupported World socket URL: ${url.hostname}`);
    }
    const mapped = new URL('/world/socket/' + encodeURIComponent(id), local);
    if (id !== 'world-latency') {
      pendingDiscovery = undefined;
      attempts = 0;
      discoveryStatus('');
    }
    mapped.protocol = local.protocol === 'https:' ? 'wss:' : 'ws:';
    observe({ kind: 'socket', original: value, mapped: mapped.href });
    return mapped.href;
  }
  Object.defineProperty(window, '__worldNetworkLog', { value: log });
  Object.defineProperty(window, '__worldLocal', { value: Object.freeze({ http, socket }) });
})();
