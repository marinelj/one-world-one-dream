'use client';

import { useEffect } from 'react';
import { hasSupabase } from '@/lib/env';
import { createClient } from '@/lib/supabase/client';
import { makeSiteBridge } from '@/lib/site-bridge';
import type { GameScript } from './GamePage';

declare global {
  interface Window {
    OneDreamSite?: ReturnType<typeof makeSiteBridge>;
    __oneDreamBooted?: boolean;
  }
}

function run(s: GameScript): Promise<void> {
  return new Promise((resolve, reject) => {
    const el = document.createElement('script');
    if (s.src) {
      el.src = s.src;
      el.async = false;
      el.onload = () => resolve();
      el.onerror = () => reject(new Error('Could not load ' + s.src));
      document.body.appendChild(el);
    } else {
      el.text = s.code || '';
      document.body.appendChild(el);
      resolve();
    }
  });
}

/** Runs the game's scripts one after another, after the page markup is in place. */
export default function GameScripts({ scripts, site }: { scripts: GameScript[]; site: boolean }) {
  useEffect(() => {
    // The game sets up globals and cannot run twice (React runs effects twice in development).
    if (window.__oneDreamBooted) return;
    window.__oneDreamBooted = true;
    if (site && hasSupabase) window.OneDreamSite = makeSiteBridge(createClient());
    (async () => {
      for (const s of scripts) await run(s);
    })().catch(e => console.error(e));
  }, [scripts, site]);
  return null;
}
