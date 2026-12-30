// Loads pictures a few at a time and tries again when the server is busy.
// Wikimedia refuses requests (HTTP 429) when too many arrive at once; a refused picture
// is retried after a pause, and the whole queue slows down with it.

export class LoadQueue {
  /**
   * load(url)  returns a promise for the loaded item
   * size       how many at the same time
   * delays     pauses before each new attempt, in milliseconds
   */
  constructor(load, { size = 5, delays = [1500, 4000, 9000, 20000, 40000] } = {}) {
    Object.assign(this, { load, size, delays, waiting: [], active: 0, pausedUntil: 0, timer: null });
  }

  /** Resolves to the item, or null if it was given up. Lower `priority` numbers go first. */
  get(url, priority = 0) {
    return new Promise((resolve) => {
      this.waiting.push({ url, priority, attempt: 0, notBefore: 0, resolve });
      this._next();
    });
  }

  /** Gives up everything that has not started (the visitor has moved on). Returns those addresses. */
  clear() {
    const dropped = this.waiting.splice(0);
    for (const job of dropped) job.resolve(null);
    return dropped.map((job) => job.url);
  }

  _next() {
    clearTimeout(this.timer);
    const now = Date.now();
    while (this.active < this.size && this.waiting.length) {
      const ready = now < this.pausedUntil ? [] : this.waiting.filter((j) => j.notBefore <= now);
      if (!ready.length) {
        const at = Math.max(this.pausedUntil, Math.min(...this.waiting.map((j) => j.notBefore)));
        this.timer = setTimeout(() => this._next(), Math.max(20, at - now));
        return;
      }
      const job = ready.reduce((a, b) => (b.priority < a.priority ? b : a));
      this.waiting.splice(this.waiting.indexOf(job), 1);
      this._run(job);
    }
  }

  async _run(job) {
    this.active++;
    try {
      job.resolve(await this.load(job.url));
    } catch {
      if (job.attempt >= this.delays.length) job.resolve(null);
      else {
        job.notBefore = Date.now() + this.delays[job.attempt++];
        this.pausedUntil = Math.max(this.pausedUntil, Date.now() + 700);
        this.waiting.push(job);
      }
    }
    this.active--;
    this._next();
  }
}
