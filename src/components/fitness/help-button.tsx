'use client';

import { useState, type ReactNode } from 'react';

/** Small "?" that opens a short how-it-works panel for the screen it sits on. */
export function HelpButton({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={`How ${title} works`}
        aria-expanded={open}
        className="fitness-help shrink-0 rounded-full border border-zinc-600 text-xs font-bold text-zinc-400 hover:text-white hover:border-zinc-400"
      >
        ?
      </button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-4" onClick={() => setOpen(false)}>
          <div className="w-full max-w-lg rounded-2xl border border-zinc-700 bg-zinc-900 p-5 text-sm text-zinc-300 space-y-2 max-h-[80vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-white">{title}</h3>
              <button type="button" onClick={() => setOpen(false)} className="text-zinc-400 hover:text-white text-sm">Close</button>
            </div>
            {children}
          </div>
        </div>
      )}
    </>
  );
}
