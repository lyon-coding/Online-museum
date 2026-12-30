// The guided story: a card that leads from painting to painting, from Manet to Miró.
import { esc } from './util.js';

export class Story {
  /**
   * steps: [{...step, artist, movement, index}] (only paintings on view)
   * onStep(step)  bring the visitor to this painting
   * onLook(step)  open it in the viewer
   * onEnd()       the visitor left or finished the story
   */
  constructor(root, { onStep, onLook, onEnd }) {
    Object.assign(this, { root, onStep, onLook, onEnd, steps: [], at: -1 });
    root.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      const d = b.dataset;
      if (d.step) this.show(+d.step);
      else if (d.act === 'next') this.at + 1 < this.steps.length ? this.show(this.at + 1) : this.end();
      else if (d.act === 'prev') this.show(this.at - 1);
      else if (d.act === 'look') this.onLook(this.steps[this.at]);
      else if (d.act === 'end') this.end();
      else if (d.act === 'fold') this.fold(!root.classList.contains('folded'));
      else if (d.act === 'back') {
        this.fold(false);
        this.onStep(this.steps[this.at]);
      }
    });
  }

  setSteps(steps) {
    this.steps = steps;
  }

  isActive() {
    return this.at >= 0;
  }

  start(at = 0) {
    if (this.steps.length) this.show(at);
  }

  /** Folded: a small pill, so the visitor can walk around freely and come back. */
  fold(on) {
    this.root.classList.toggle('folded', on);
    document.body.classList.toggle('in-story', this.isActive() && !on);
  }

  end() {
    this.at = -1;
    this.root.classList.remove('show');
    this.fold(false);
    this.onEnd && this.onEnd();
  }

  show(i) {
    if (i < 0 || i >= this.steps.length) return;
    this.at = i;
    const s = this.steps[i];
    const prev = this.steps[i - 1];
    const last = i === this.steps.length - 1;
    const kicker = !prev
      ? `The starting point: ${s.movement.short}`
      : prev.movement.id === s.movement.id
        ? s.movement.short
        : `${prev.movement.short} → ${s.movement.short}`;
    this.root.innerHTML = `
      <div class="st-bar" role="group" aria-label="Steps">${this.steps
        .map((x, k) => `<button data-step="${k}" class="${k < i ? 'done' : k === i ? 'now' : ''}" style="--c:${x.movement.color}" aria-label="Step ${k + 1}: ${esc(x.artist.name)}" title="${esc(x.artist.name)}: ${esc(x.title)}"></button>`)
        .join('')}</div>
      <div class="st-full">
        <div class="st-tools">
          <button class="icon-btn" data-act="fold" aria-label="Fold the story and walk freely" title="Fold and walk freely">–</button>
          <button class="icon-btn" data-act="end" aria-label="Leave the story" title="Leave the story">✕</button>
        </div>
        <div class="rc-kicker" style="--c:${s.movement.color}"><span class="dot"></span>${esc(kicker)}</div>
        <div class="rc-title">${esc(s.title)}</div>
        <p>${esc(s.text)}</p>
        <div class="st-work">${esc(s.artist.name)}, <em>${esc(s.painting)}</em>, ${esc(s.date)}</div>
        <div class="st-actions">
          <button class="btn ghost" data-act="prev" ${i ? '' : 'disabled'} aria-label="Previous step">←</button>
          <button class="btn ghost" data-act="look">Look closer</button>
          <button class="btn primary" data-act="next">${last ? 'Finish' : 'Next →'}</button>
        </div>
      </div>
      <div class="st-pill">
        <button class="btn ghost" data-act="back">Story, step ${i + 1} of ${this.steps.length}: continue</button>
        <button class="icon-btn" data-act="end" aria-label="Leave the story">✕</button>
      </div>`;
    this.root.classList.add('show');
    this.fold(false);
    this.onStep(s);
  }
}
