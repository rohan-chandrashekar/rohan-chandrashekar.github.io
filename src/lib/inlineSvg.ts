import fs from 'node:fs';
import path from 'node:path';

/**
 * Build-time helper: read a local SVG from /public and return it as markup so
 * CSS can animate its parts (see .arch-svg in global.css).
 *
 * `prefix` makes the SVG's internal ids unique, so several diagrams (or two
 * copies of the same one) can live on one page without their gradients and
 * arrow markers colliding.
 */
export function inlineSvg(
  src: string | undefined,
  prefix: string,
  label?: string,
  fit: 'meet' | 'slice' = 'meet'
): string | null {
  if (!src || !src.startsWith('/') || !src.endsWith('.svg')) return null;
  try {
    const raw = fs.readFileSync(path.join(process.cwd(), 'public', src), 'utf8');
    return raw
      .replace(/id="([^"]+)"/g, `id="${prefix}-$1"`)
      .replace(/url\(#([^)]+)\)/g, `url(#${prefix}-$1)`)
      .replace(
        '<svg ',
        `<svg class="arch-svg" preserveAspectRatio="xMidYMid ${fit}" role="img" aria-label="${(label ?? prefix).replace(/"/g, '')}" `
      );
  } catch {
    return null;
  }
}
