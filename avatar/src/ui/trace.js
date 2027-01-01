// The displacement trace: left and right N3 vertical motion, in millimetres,
// over a sliding window. Same reading the upstream studio reports.
export class Trace {
  constructor(canvas, { seconds = 6 } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.seconds = seconds;
    this.left = [];   // {t, mm}
    this.right = [];
    this.t = 0;
    this.stats = { left: 0, right: 0, min: 0, max: 0 };
  }

  reset() {
    this.left.length = 0;
    this.right.length = 0;
    this.t = 0;
  }

  sample(dt, leftMm, rightMm) {
    this.t += dt;
    this.left.push({ t: this.t, v: leftMm });
    this.right.push({ t: this.t, v: rightMm });
    const cutoff = this.t - this.seconds;
    while (this.left.length && this.left[0].t < cutoff) this.left.shift();
    while (this.right.length && this.right[0].t < cutoff) this.right.shift();
    this.stats.left = leftMm;
    this.stats.right = rightMm;
  }

  draw() {
    const { ctx, canvas } = this;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    let peak = 1;
    for (const s of [...this.left, ...this.right]) peak = Math.max(peak, Math.abs(s.v));
    peak = Math.ceil(peak / 5) * 5;
    const mid = h / 2;
    const t0 = this.t - this.seconds;

    // grid
    ctx.strokeStyle = 'rgba(243,231,221,0.10)';
    ctx.lineWidth = 1;
    ctx.font = '9px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(189,168,154,0.85)';
    const step = peak > 30 ? 20 : peak > 12 ? 10 : 5;
    for (let mm = -peak; mm <= peak; mm += step) {
      const y = mid - (mm / peak) * (h / 2 - 6);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
      ctx.fillText(`${mm}`, 3, y - 2);
    }
    ctx.strokeStyle = 'rgba(243,231,221,0.25)';
    ctx.beginPath();
    ctx.moveTo(0, mid);
    ctx.lineTo(w, mid);
    ctx.stroke();

    const series = [
      { data: this.left, color: '#e8b29b', label: 'L' },
      { data: this.right, color: '#9fb6ff', label: 'R' },
    ];
    for (const { data, color, label } of series) {
      if (data.length < 2) continue;
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let i = 0; i < data.length; i++) {
        const x = ((data[i].t - t0) / this.seconds) * w;
        const y = mid - (data[i].v / peak) * (h / 2 - 6);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      const last = data[data.length - 1];
      const y = mid - (last.v / peak) * (h / 2 - 6);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(w - 2, y, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillText(`${label} ${last.v >= 0 ? '+' : ''}${last.v.toFixed(1)} mm`, w - 86, y - 4);
    }
  }
}
