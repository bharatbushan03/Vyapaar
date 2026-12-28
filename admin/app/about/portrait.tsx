'use client';
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../icons';

export default function PortraitArt() {
  const [art, setArt] = useState(false);
  const photo = useRef<HTMLImageElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!art || !photo.current) return;
    const image = photo.current;
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    let frame = 0;
    function draw() {
      if (!ctx) return;
      const size = 126;
      ctx.drawImage(image, 0, 0, size, size);
      const pixels = ctx.getImageData(0, 0, size, size).data;
      const start = performance.now();
      const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
      const render = (now: number) => {
        const progress = still ? 1 : Math.min(1, (now - start) / 850);
        ctx.fillStyle = '#112e26';
        ctx.fillRect(0, 0, 756, 756);
        for (let j = 0; j < size * size; j++) {
          const offset = j * 4;
          const x = (j % size) * 6 - 375,
            y = Math.floor(j / size) * 6 - 375;
          const theta = (1 - progress) ** 3 * (0.3 + Math.hypot(x, y) / 150);
          const dx = 378 + x * Math.cos(theta) - y * Math.sin(theta);
          const dy = 378 + y * Math.cos(theta) + x * Math.sin(theta);
          ctx.fillStyle = 'rgb(' + pixels[offset] + ',' + pixels[offset + 1] + ',' + pixels[offset + 2] + ')';
          ctx.beginPath();
          ctx.arc(dx, dy, 3.15, 0, Math.PI * 2);
          ctx.fill();
        }
        if (progress < 1) frame = requestAnimationFrame(render);
      };
      frame = requestAnimationFrame(render);
    }
    if (image.complete) draw();
    else image.addEventListener('load', draw);
    return () => {
      cancelAnimationFrame(frame);
      image.removeEventListener('load', draw);
    };
  }, [art]);
  return (
    <div className="portrait-art">
      <img src="/market/pickup.webp" alt="A shopkeeper handing a grocery order to a customer" ref={photo} />
      {art && <canvas aria-hidden="true" ref={canvas} width={756} height={756} />}
      <button aria-pressed={art} onClick={() => setArt(!art)}>
        <Icon name="sun" size={17} />
        {art ? 'Show photo' : 'Reveal dot portrait'}
      </button>
    </div>
  );
}
