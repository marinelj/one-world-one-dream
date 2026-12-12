import { preload } from 'react-dom';
import pages from '@/.game/pages.json';
import GameScripts from './GameScripts';

export type GameKey = keyof typeof pages;
export type GameScript = { src?: string; code?: string };

export function gameTitle(key: GameKey) {
  return pages[key].title;
}

/**
 * Shows one of the game's HTML pages (index.html, dreamwalk.html, ...) inside Next.js:
 * its own styles, its markup, then its scripts in their original order.
 * `site` turns on accounts and the shared database for that page.
 */
export default function GamePage({ page, site = false }: { page: GameKey; site?: boolean }) {
  const p = pages[page];
  const scripts = p.scripts as GameScript[];
  for (const s of scripts) if (s.src) preload(s.src, { as: 'script' });
  return (
    <>
      {p.styles.map((css, i) => (
        <style key={i} dangerouslySetInnerHTML={{ __html: css }} />
      ))}
      <div id="game-root" style={{ display: 'contents' }} dangerouslySetInnerHTML={{ __html: p.body }} />
      <GameScripts scripts={scripts} site={site} />
    </>
  );
}
