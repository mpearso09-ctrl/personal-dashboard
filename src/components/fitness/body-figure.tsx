'use client';

import { useRef, useState } from 'react';

import type { MuscleId } from '@/lib/fitness-body';

export type { MuscleId };

type RegionId = 'shoulders' | 'chest' | 'arms' | 'core' | 'back' | 'glutes' | 'legs' | 'calves';

const REGION_GROUPS: Record<RegionId, MuscleId[]> = {
  shoulders: ['shoulders'],
  chest: ['chest'],
  arms: ['biceps', 'triceps'],
  core: ['core'],
  back: ['back'],
  glutes: ['glutes'],
  legs: ['quads', 'hamstrings'],
  calves: ['calves'],
};

const FRONT: { id: RegionId; d: string }[] = [
  { id: 'shoulders', d: 'M62 78c8-10 20-14 38-14s30 4 38 14c-6 8-16 12-38 12s-32-4-38-12z' },
  { id: 'chest', d: 'M70 92c10 4 20 6 30 6s20-2 30-6c2 16-4 30-30 32-26-2-32-16-30-32z' },
  { id: 'arms', d: 'M48 96c-8 18-10 40-6 58 8 2 14-2 16-10 2-16 2-32-2-46-2-2-6-2-8-2zm104 0c8 18 10 40 6 58-8 2-14-2-16-10-2-16-2-32 2-46 2-2 6-2 8-2z' },
  { id: 'core', d: 'M78 128c8 4 16 6 22 6s14-2 22-6c2 22-2 40-22 44-20-4-24-22-22-44z' },
  { id: 'legs', d: 'M78 176c6 4 14 6 22 6s16-2 22-6c4 28 2 58-6 86-8 2-14 2-16-4-2-20 0-40 0-54 0 14 2 34 0 54-2 6-8 6-16 4-8-28-10-58-6-86z' },
  { id: 'calves', d: 'M80 250c6 2 10 2 14 0 2 16 0 32-4 42-6 1-10 0-12-6 0-12 0-24 2-36zm36 0c6 2 10 2 14 0 2 12 2 24 2 36-2 6-6 7-12 6-4-10-6-26-4-42z' },
];

const BACK: { id: RegionId; d: string }[] = [
  { id: 'shoulders', d: 'M62 78c8-10 20-14 38-14s30 4 38 14c-6 8-16 12-38 12s-32-4-38-12z' },
  { id: 'back', d: 'M70 92c10 6 20 8 30 8s20-2 30-8c4 28-2 52-30 58-28-6-34-30-30-58z' },
  { id: 'arms', d: 'M48 96c-8 18-10 40-6 58 8 2 14-2 16-10 2-16 2-32-2-46-2-2-6-2-8-2zm104 0c8 18 10 40 6 58-8 2-14-2-16-10-2-16-2-32 2-46 2-2 6-2 8-2z' },
  { id: 'glutes', d: 'M74 154c8 6 16 8 26 8s18-2 26-8c2 14-4 26-26 28-22-2-28-14-26-28z' },
  { id: 'legs', d: 'M78 184c6 4 14 6 22 6s16-2 22-6c4 26 2 54-6 80-8 2-14 2-16-4-2-18 0-38 0-50 0 12 2 32 0 50-2 6-8 6-16 4-8-26-10-54-6-80z' },
  { id: 'calves', d: 'M80 252c6 2 10 2 14 0 2 16 0 30-4 40-6 1-10 0-12-6 0-12 0-22 2-34zm36 0c6 2 10 2 14 0 2 12 2 22 2 34-2 6-6 7-12 6-4-10-6-24-4-40z' },
];

function regionHeat(id: RegionId, heat: Record<MuscleId, number>): number {
  return Math.max(0, ...REGION_GROUPS[id].map((group) => heat[group] ?? 0));
}

function regionSelected(id: RegionId, selected: MuscleId): boolean {
  return REGION_GROUPS[id].includes(selected);
}

export function BodyFigure({
  mode,
  bodyFatPct,
  selected,
  heat,
  onPick,
}: {
  mode: 'fat' | 'muscle';
  bodyFatPct: number | null;
  selected: MuscleId;
  heat: Record<MuscleId, number>;
  onPick: (id: MuscleId) => void;
}) {
  const [yaw, setYaw] = useState(-18);
  const drag = useRef<{ x: number; yaw: number } | null>(null);
  const back = Math.cos((yaw * Math.PI) / 180) < 0;
  const fat = bodyFatPct == null ? 0.08 : Math.max(0.02, Math.min(0.22, (bodyFatPct - 8) * 0.008));
  const regions = back ? BACK : FRONT;

  return (
    <div
      className="relative h-full min-h-[320px] w-full cursor-grab touch-pan-y active:cursor-grabbing"
      onPointerDown={(e) => {
        drag.current = { x: e.clientX, yaw };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (!drag.current) return;
        setYaw(drag.current.yaw + (e.clientX - drag.current.x) * 0.4);
      }}
      onPointerUp={() => { drag.current = null; }}
      onPointerCancel={() => { drag.current = null; }}
      role="img"
      aria-label="Body figure that turns as you drag it"
    >
      <svg viewBox="0 0 200 340" className="mx-auto h-full max-h-[520px] w-full">
        <ellipse cx="100" cy="318" rx="62" ry="10" fill="none" stroke="#1b6377" strokeWidth="1.5" />
        <ellipse cx="100" cy="318" rx="42" ry="6" fill="none" stroke="#6fdcf5" strokeWidth="1.2" opacity="0.7" />
        <g transform={`translate(100 20) scale(${1 + fat} 1) translate(-100 -20)`}>
          <ellipse cx="100" cy="42" rx="22" ry="24" fill="#0a3d4c" stroke="#6fdcf5" strokeWidth="1.4" />
          <path d="M78 64c-18 8-28 22-30 40l-8 70c8 4 16 2 20-6l8-48 4 8v70c0 28-4 58-8 86 10 4 20 4 24-4 4-28 6-58 8-86h8c2 28 4 58 8 86 4 8 14 8 24 4-4-28-8-58-8-86v-70l4-8 8 48c4 8 12 10 20 6l-8-70c-2-18-12-32-30-40z" fill="#0b4556" stroke="#6fdcf5" strokeWidth="1.4" />
          {mode === 'fat' && bodyFatPct != null && (
            <ellipse cx="100" cy="148" rx={28 + fat * 80} ry={36 + fat * 40} fill="#ff9b52" opacity={0.18 + fat} />
          )}
          {regions.map((region) => {
            const on = mode === 'muscle' && regionSelected(region.id, selected);
            const glow = mode === 'muscle' ? Math.min(1, regionHeat(region.id, heat)) : 0;
            return (
              <path
                key={region.id}
                d={region.d}
                fill={on ? '#8fe6fa' : `rgba(111,220,245,${0.08 + glow * 0.55})`}
                stroke={on ? '#e6f7fb' : 'transparent'}
                strokeWidth="1.2"
                className={mode === 'muscle' ? 'cursor-pointer' : undefined}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  if (mode === 'muscle') onPick(REGION_GROUPS[region.id][0]);
                }}
              />
            );
          })}
        </g>
      </svg>
      <p className="pointer-events-none absolute bottom-2 left-0 right-0 text-center text-xs text-[#a9cdd8]">
        Drag to turn · {back ? 'back' : 'front'}
      </p>
    </div>
  );
}
