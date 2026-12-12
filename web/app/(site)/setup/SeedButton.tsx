'use client';

import { useState } from 'react';

export default function SeedButton() {
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'error'>('idle');
  const [text, setText] = useState('');
  async function go() {
    setState('busy');
    try {
      const r = await fetch('/api/setup/seed', { method: 'POST' });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'Failed');
      setState('done');
      setText(`Done: ${j.loaded} sample dreams are in the database (${j.added} added now).`);
    } catch (e) {
      setState('error');
      setText(e instanceof Error ? e.message : String(e));
    }
  }
  return (
    <div style={{ marginTop: 10 }}>
      <button className="btn" onClick={go} disabled={state === 'busy' || state === 'done'}>
        {state === 'busy' ? 'Loading… (about 10 seconds)' : 'Load the 1,000 sample dreams'}
      </button>
      {text && <div className={'msg ' + (state === 'done' ? 'ok' : 'err')}>{text}</div>}
    </div>
  );
}
