'use client';
import { useRef, useState } from 'react';
const chapters = [
  [0, 'Meet Asha'],
  [14, 'Find a shop'],
  [27, 'Voice and text'],
  [52, 'WhatsApp request'],
  [76, 'Confirm and reserve'],
  [100, 'Pack and collect'],
  [128, 'Manage inventory'],
  [154, 'Shops and reporting'],
] as const;
export default function Video() {
  const player = useRef<HTMLVideoElement>(null);
  const [position, setPosition] = useState(0);
  return (
    <div className="watch">
      <video
        controls
        playsInline
        preload="metadata"
        aria-label="Vyapaar demo, three minutes"
        poster="/market/cover.webp"
        ref={player}
        onTimeUpdate={(e) => setPosition(e.currentTarget.currentTime)}
        src="/market/walkthrough.mp4"
      />
      <div>
        {chapters.map(([time, name], i) => (
          <button
            type="button"
            key={name}
            aria-current={position >= time && position < (chapters[i + 1]?.[0] ?? Infinity)}
            onClick={() => {
              if (player.current) {
                player.current.currentTime = time;
                void player.current.play().catch(() => player.current?.focus());
              }
            }}
          >
            <span>
              {Math.floor(time / 60)}:{String(time % 60).padStart(2, '0')}
            </span>
            {name}
          </button>
        ))}
      </div>
    </div>
  );
}
