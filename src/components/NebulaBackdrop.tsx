import React, { useEffect, useRef } from 'react';

/**
 * NebulaBackdrop — flat ink-black canvas: solid background, faint stars,
 * and a spectrum bar strip along the bottom that breathes at rest and
 * dances while music plays. Solid colors only, no gradients.
 */
export const NebulaBackdrop: React.FC<{
  isPlaying: boolean;
  progressMs: number;
}> = ({ isPlaying, progressMs }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const playingRef = useRef(isPlaying);
  playingRef.current = isPlaying;
  const progressRef = useRef(progressMs);
  progressRef.current = progressMs;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches;

    let raf = 0;
    let width = 0;
    let height = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const BAR_COUNT = 56;
    const bars = new Array<number>(BAR_COUNT).fill(0.08);
    let energy = 0.15;

    const draw = (now: number) => {
      const t = now / 1000;
      ctx.clearRect(0, 0, width, height);

      // Flat solid base
      ctx.fillStyle = '#0a0a0b';
      ctx.fillRect(0, 0, width, height);

      // Faint stars (solid dots, gentle twinkle)
      for (let i = 0; i < 42; i++) {
        const sx = (((i * 2654435761) % 1000) / 1000) * width;
        const sy = (((i * 2246822519) % 1000) / 1000) * height * 0.7;
        const tw = 0.35 + 0.65 * Math.abs(Math.sin(t * 0.7 + i));
        ctx.globalAlpha = tw * 0.4;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(sx, sy, 1.4, 1.4);
      }
      ctx.globalAlpha = 1;

      // Two diagonal comet streaks drifting slowly (from the reference
      // video's space scene) — flat solid lines with a soft glow.
      const drift = Math.sin(t * 0.11) * 36;
      const streak = (
        x1: number,
        y1: number,
        x2: number,
        y2: number,
        color: string,
        alpha: number,
      ) => {
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.lineCap = 'round';
        ctx.shadowColor = color;
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        ctx.restore();
      };
      streak(
        width * 0.06 + drift,
        height * 0.74,
        width * 0.6,
        height * 0.3,
        '#d946ef',
        0.5,
      );
      streak(
        width * 0.14 - drift,
        height * 0.86,
        width * 0.68,
        height * 0.38,
        '#a3e635',
        0.4,
      );

      // Spectrum strip — flat signal-yellow bars, alpha by height
      const targetEnergy = playingRef.current ? 1 : 0.18;
      energy += (targetEnergy - energy) * 0.04;
      const barGap = 3;
      const barW = Math.max(2, (width - (BAR_COUNT - 1) * barGap) / BAR_COUNT);
      const maxBarH = Math.min(150, height * 0.22);
      const progressPhase = progressRef.current / 1000;

      for (let i = 0; i < BAR_COUNT; i++) {
        const n =
          0.5 +
          0.5 *
            Math.sin(t * 1.7 + i * 0.55) *
            Math.cos(t * 1.13 + i * 0.21) *
            Math.sin(progressPhase * 0.9 + i * 0.31);
        const target = 0.06 + Math.abs(n) * 0.94 * energy;
        bars[i] += (target - bars[i]) * 0.18;
        const h = Math.max(2, bars[i] * maxBarH);
        const x = i * (barW + barGap);
        const y = height - h;
        ctx.fillStyle = `rgba(255, 214, 10, ${0.05 + bars[i] * 0.4})`;
        ctx.beginPath();
        ctx.roundRect(x, y, barW, h, [barW / 2, barW / 2, 0, 0]);
        ctx.fill();
      }
    };

    if (reducedMotion) {
      draw(0);
    } else {
      const loop = (now: number) => {
        draw(now);
        raf = window.requestAnimationFrame(loop);
      };
      raf = window.requestAnimationFrame(loop);
    }

    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 h-full w-full"
    />
  );
};
