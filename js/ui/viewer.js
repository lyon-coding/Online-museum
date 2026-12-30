// Full-screen painting viewer: enlarged image with zoom and pan, description, source and licence.
//  - click / double-tap to zoom in on a spot, wheel or pinch to zoom, drag to move around
//  - swipe, arrow keys or the side buttons for the previous / next painting
import { esc } from './util.js';

const MAX_ZOOM = 6;

export class Viewer {
  /**
   * onClose()         the viewer was closed
   * onShow(index)     a painting is now displayed
   * related(work)     [{label, sub, color, go}] paintings made at the same time by others
   */
  constructor(root, { onClose, onShow, related } = {}) {
    this.root = root;
    this.onClose = onClose;
    this.onShow = onShow;
    this.related = related;
    this.works = [];
    this.index = 0;
    this.view = { s: 1, x: 0, y: 0 };
    root.innerHTML = `
      <div class="viewer-backdrop" data-close></div>
      <div class="viewer-box" role="dialog" aria-modal="true" aria-label="Painting">
        <button class="icon-btn viewer-close" data-close aria-label="Close">✕</button>
        <div class="viewer-image">
          <div class="spinner"></div>
          <div class="viewer-wait" role="status"></div>
          <img alt="" draggable="false" />
          <button class="icon-btn nav prev" aria-label="Previous painting">‹</button>
          <button class="icon-btn nav next" aria-label="Next painting">›</button>
          <div class="zoom-bar">
            <button class="icon-btn" data-zoom="out" aria-label="Zoom out">−</button>
            <span class="zoom-level" aria-live="polite">100%</span>
            <button class="icon-btn" data-zoom="in" aria-label="Zoom in">+</button>
          </div>
        </div>
        <div class="viewer-text">
          <div class="viewer-count"></div>
          <h2 class="viewer-title"></h2>
          <div class="viewer-meta"></div>
          <p class="viewer-desc"></p>
          <div class="viewer-related"></div>
          <div class="viewer-credit"></div>
        </div>
      </div>`;
    this.img = root.querySelector('img');
    this.imgBox = root.querySelector('.viewer-image');
    this.level = root.querySelector('.zoom-level');
    root.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => this.close()));
    root.querySelector('.prev').addEventListener('click', () => this.go(-1));
    root.querySelector('.next').addEventListener('click', () => this.go(1));
    root.querySelectorAll('[data-zoom]').forEach((b) =>
      b.addEventListener('click', () => {
        const r = this.imgBox.getBoundingClientRect();
        this._zoomAt(this.view.s * (b.dataset.zoom === 'in' ? 1.6 : 1 / 1.6), r.left + r.width / 2, r.top + r.height / 2, true);
      })
    );
    this.wait = root.querySelector('.viewer-wait');
    this.img.addEventListener('load', () => {
      this.imgBox.classList.remove('loading');
      this.wait.textContent = '';
    });
    this.img.addEventListener('error', () => this._fallback());
    this._bindGestures();
    window.addEventListener('keydown', (e) => {
      if (!this.isOpen()) return;
      if (e.key === 'Escape') this.close();
      if (e.key === 'ArrowLeft') this.go(-1);
      if (e.key === 'ArrowRight') this.go(1);
      if (e.key === '+' || e.key === '=') root.querySelector('[data-zoom="in"]').click();
      if (e.key === '-') root.querySelector('[data-zoom="out"]').click();
    });
  }

  isOpen() {
    return this.root.classList.contains('open');
  }

  open(works, index, artist) {
    this.works = works;
    this.artist = artist;
    this.index = index;
    this.root.classList.add('open');
    this._render();
  }

  close() {
    if (!this.isOpen()) return;
    this.root.classList.remove('open');
    clearTimeout(this._retry);
    this.img.removeAttribute('src');
    this.onClose && this.onClose();
  }

  go(d) {
    if (!this.works.length) return;
    this.index = (this.index + d + this.works.length) % this.works.length;
    this._render();
  }

  // ── zoom & pan ──

  _apply(animate = false) {
    const v = this.view;
    // keep the picture from being dragged out of sight
    const box = this.imgBox.getBoundingClientRect();
    const mx = Math.max(0, (this.img.offsetWidth * v.s - box.width) / 2 + 24);
    const my = Math.max(0, (this.img.offsetHeight * v.s - box.height) / 2 + 24);
    if (v.s <= 1.001) v.x = v.y = 0;
    else {
      v.x = Math.max(-mx, Math.min(mx, v.x));
      v.y = Math.max(-my, Math.min(my, v.y));
    }
    this.img.classList.toggle('smooth', animate);
    this.img.style.transform = v.s <= 1.001 && !v.x ? '' : `translate(${v.x}px, ${v.y}px) scale(${v.s})`;
    this.imgBox.classList.toggle('zoomed', v.s > 1.001);
    this.level.textContent = `${Math.round(v.s * 100)}%`;
    if (v.s > 1.3) this._loadLarge();
  }

  /** Zooms while keeping the point under (cx, cy) in place. */
  _zoomAt(scale, cx, cy, animate) {
    const v = this.view;
    const s = Math.max(1, Math.min(MAX_ZOOM, scale));
    const r = this.imgBox.getBoundingClientRect();
    // the picture is centred in the padded box: offsets are measured from its resting centre
    const ox = cx - (r.left + this.img.offsetLeft + this.img.offsetWidth / 2);
    const oy = cy - (r.top + this.img.offsetTop + this.img.offsetHeight / 2);
    v.x = ox - ((ox - v.x) * s) / v.s;
    v.y = oy - ((oy - v.y) * s) / v.s;
    v.s = s;
    this._apply(animate);
  }

  _bindGestures() {
    const box = this.imgBox;
    const pts = new Map();
    let start = null; // gesture start
    let pinch = null;
    let moved = 0;
    const isUi = (e) => e.target.closest('button');
    box.addEventListener('pointerdown', (e) => {
      if (isUi(e) || pts.size >= 2) return;
      box.setPointerCapture(e.pointerId);
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 1) {
        moved = 0;
        start = { x: e.clientX, y: e.clientY, vx: this.view.x, vy: this.view.y, type: e.pointerType, t: performance.now(), onImage: e.target === this.img };
      } else {
        const [a, b] = [...pts.values()];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), s: this.view.s };
        moved = 99;
      }
    });
    box.addEventListener('pointermove', (e) => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && pts.size === 2) {
        const [a, b] = [...pts.values()];
        this._zoomAt((pinch.s * Math.hypot(a.x - b.x, a.y - b.y)) / Math.max(20, pinch.d), (a.x + b.x) / 2, (a.y + b.y) / 2, false);
        return;
      }
      if (!start) return;
      const dx = e.clientX - start.x;
      const dy = e.clientY - start.y;
      moved = Math.max(moved, Math.hypot(dx, dy));
      if (this.view.s > 1.001) {
        this.view.x = start.vx + dx;
        this.view.y = start.vy + dy;
        this._apply();
      } else if (start.type !== 'mouse' && moved > 8) {
        // follow the finger while swiping to another painting
        this.img.classList.remove('smooth');
        this.img.style.transform = `translateX(${dx * 0.6}px)`;
      }
    });
    const end = (e) => {
      if (!pts.delete(e.pointerId)) return;
      if (pinch) {
        pinch = null;
        const left = [...pts.values()][0];
        start = left ? { x: left.x, y: left.y, vx: this.view.x, vy: this.view.y, type: 'touch', t: 0 } : null;
        return;
      }
      const s0 = start;
      start = null;
      if (!s0) return;
      if (e.type === 'pointercancel') return this._apply(true);
      const dx = e.clientX - s0.x;
      const dy = e.clientY - s0.y;
      if (this.view.s <= 1.001 && s0.type !== 'mouse' && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.3) return this.go(dx < 0 ? 1 : -1);
      if (moved < 8 && performance.now() - s0.t < 500 && s0.onImage) {
        // click or tap: zoom in on that spot, or back out
        this._zoomAt(this.view.s > 1.001 ? 1 : 2.5, e.clientX, e.clientY, true);
      } else this._apply(true);
    };
    box.addEventListener('pointerup', end);
    box.addEventListener('pointercancel', end);
    box.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this._zoomAt(this.view.s * Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) * 0.006), e.clientX, e.clientY, false);
      },
      { passive: false }
    );
  }

  /** Swaps in a larger file once the visitor zooms in. */
  _loadLarge() {
    const { info } = this.works[this.index];
    if (this._large || !info || info.placeholder) return;
    this._large = true;
    const big = info.ow && info.ow > 3000 ? info.thumb.replace(/\/\d+px-/, '/1920px-') : info.url;
    if (!big || big === this.img.src) return;
    const at = this.index;
    const pre = new Image();
    pre.onload = () => {
      // same shape, more pixels: keep the size on screen while swapping
      if (this.isOpen() && this.index === at && this._large) {
        this.img.style.width = `${this.img.offsetWidth}px`;
        this.img.src = big;
      }
    };
    pre.src = big;
  }

  _fallback() {
    if (!this._sources || !this.isOpen()) return;
    // Refused or interrupted: usually Wikimedia is busy. Alternate between the two files, waiting longer each time.
    this.imgBox.classList.add('loading');
    const n = ++this._tries;
    if (n > 7) {
      this.wait.textContent = 'Wikimedia Commons is not sending this picture right now. Try again in a few minutes.';
      this.imgBox.classList.add('failed');
      return;
    }
    this.wait.textContent = 'Wikimedia Commons is busy. Trying again…';
    clearTimeout(this._retry);
    this._retry = setTimeout(() => {
      this.img.removeAttribute('src');
      this.img.src = this._sources[n % 3 === 2 ? 1 : 0];
    }, Math.min(15000, 1500 * 1.7 ** (n - 1)));
  }

  _render() {
    const { painting, info } = this.works[this.index];
    const a = this.artist;
    this.view = { s: 1, x: 0, y: 0 };
    clearTimeout(this._retry);
    this._tries = 0;
    this.wait.textContent = '';
    this.imgBox.classList.remove('failed');
    this._large = false;
    this.img.style.width = '';
    this._apply();
    this.imgBox.classList.add('loading');
    this.root.querySelector('.viewer-count').textContent = `${a.name} · painting ${this.index + 1} of ${this.works.length}`;
    this.root.querySelector('.viewer-title').textContent = painting.title;
    const age = Math.floor(painting.year) - a.born;
    this.root.querySelector('.viewer-meta').innerHTML = [esc(painting.date), painting.collection ? esc(painting.collection) : '', `${esc(a.short)} was about ${age}`].filter(Boolean).join(' · ');
    this.root.querySelector('.viewer-desc').textContent = painting.desc;
    this.root.querySelector('.viewer-text').scrollTop = 0;
    const rel = this.related ? this.related(this.works[this.index]) : [];
    const relBox = this.root.querySelector('.viewer-related');
    relBox.innerHTML = rel.length
      ? `<h4>Painted at the same moment</h4>${rel.map((r, i) => `<button data-rel="${i}" style="--c:${r.color}"><strong>${esc(r.label)}</strong><small>${esc(r.sub)}</small></button>`).join('')}`
      : '';
    relBox.querySelectorAll('[data-rel]').forEach((b) => b.addEventListener('click', () => rel[+b.dataset.rel].go()));
    const credit = this.root.querySelector('.viewer-credit');
    if (info && !info.placeholder) {
      this._sources = [info.thumb, info.url];
      this.img.src = info.thumb;
      this.img.alt = `${painting.title} by ${a.name}`;
      credit.innerHTML = `Image: <a href="${esc(info.page)}" target="_blank" rel="noopener">Wikimedia Commons</a> · ${esc(info.license || 'Public domain')}${info.credit ? ' · ' + esc(info.credit) : ''}`;
    } else {
      this._sources = null;
      this.img.removeAttribute('src');
      this.imgBox.classList.remove('loading');
      credit.textContent = 'Developer placeholder — no image loaded.';
    }
    this.onShow && this.onShow(this.index);
  }
}
