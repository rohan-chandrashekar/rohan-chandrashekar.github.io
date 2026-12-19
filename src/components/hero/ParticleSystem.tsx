import { useEffect, useRef } from 'react';

// ---------------------------------------------------------------------------
// "Live system" hero visual: a breathing 3D particle blob (plain 2D canvas,
// no WebGL / three.js) with the projects as glowing nodes on its surface and
// data packets travelling between them.
//
//  - Mouse: particles scatter away from the cursor; the blob tilts toward it.
//  - Drag: spins the blob (with inertia).
//  - Hover / click a node: highlights it / opens that page.
//  - prefers-reduced-motion: a single static frame (redrawn on hover only).
//  - Pauses when off-screen or when the tab is hidden.
// ---------------------------------------------------------------------------

export type SystemNode = { label: string; href: string; color: string };

type Props = {
  nodes: SystemNode[];
  edges: [number, number][];
  className?: string;
};

type RGB = [number, number, number];

const DARK_PALETTE: RGB[] = [
  [56, 189, 248], // sky-400
  [167, 139, 250], // violet-400
  [52, 211, 153], // emerald-400
];
const LIGHT_PALETTE: RGB[] = [
  [2, 132, 199], // sky-600
  [124, 58, 237], // violet-600
  [5, 150, 105], // emerald-600
];

const GOLDEN = Math.PI * (3 - Math.sqrt(5));
const FOV = 800;

function paletteAt(p: RGB[], t: number): RGB {
  const u = Math.max(0, Math.min(1, t)) * (p.length - 1);
  const i = Math.min(p.length - 2, Math.floor(u));
  const f = u - i;
  const a = p[i];
  const b = p[i + 1];
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
}

function hexToRgb(hex: string): RGB {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const easeOutCubic = (x: number) => 1 - Math.pow(1 - x, 3);

/** Spherical interpolation between two unit vectors. */
function slerp(a: number[], b: number[], t: number): [number, number, number] {
  const dot = Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
  const omega = Math.acos(dot);
  if (omega < 1e-4) return [a[0], a[1], a[2]];
  const s = Math.sin(omega);
  const wa = Math.sin((1 - t) * omega) / s;
  const wb = Math.sin(t * omega) / s;
  return [a[0] * wa + b[0] * wb, a[1] * wa + b[1] * wb, a[2] * wa + b[2] * wb];
}

async function go(href: string) {
  try {
    const m = await import('astro:transitions/client');
    m.navigate(href);
  } catch {
    window.location.href = href;
  }
}

export default function ParticleSystem({ nodes, edges, className }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const coarse = window.matchMedia('(pointer: coarse)').matches;
    const wide = window.matchMedia('(min-width: 1024px)');
    const N = coarse || window.innerWidth < 768 ? 650 : 1500;

    // --- geometry -----------------------------------------------------------
    const base = new Float32Array(N * 3);
    const scatter = new Float32Array(N * 3);
    const seed = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const y = 1 - (i / (N - 1)) * 2;
      const r = Math.sqrt(1 - y * y);
      const phi = i * GOLDEN;
      base[i * 3] = Math.cos(phi) * r;
      base[i * 3 + 1] = y;
      base[i * 3 + 2] = Math.sin(phi) * r;
      seed[i] = Math.random();
      // Start scattered far away; particles "assemble" into the blob on load.
      const u = Math.random() * 2 - 1;
      const th = Math.random() * Math.PI * 2;
      const rr = 2.2 + Math.random() * 2.5;
      const sr = Math.sqrt(1 - u * u);
      scatter[i * 3] = Math.cos(th) * sr * rr;
      scatter[i * 3 + 1] = u * rr;
      scatter[i * 3 + 2] = Math.sin(th) * sr * rr;
    }

    const K = nodes.length;
    const nodeDirs = nodes.map((_, k) => {
      const y = 0.78 - (k / Math.max(1, K - 1)) * 1.56;
      const r = Math.sqrt(1 - y * y);
      const phi = k * GOLDEN * 1.0 + 0.4;
      return [Math.cos(phi) * r, y, Math.sin(phi) * r];
    });
    const nodeRgb = nodes.map((n) => hexToRgb(n.color));
    const edgeOffset = edges.map(() => Math.random());

    // --- state --------------------------------------------------------------
    let W = 0;
    let H = 0;
    let cx = 0;
    let cy = 0;
    let R = 0;
    let dpr = 1;
    let yaw = 0.6;
    let spin = 0; // drag inertia
    let tiltYaw = 0;
    let tiltPitch = 0;
    const mouse = { x: 0, y: 0, nx: 0, ny: 0, inside: false };
    let dragging = false;
    let dragDist = 0;
    let lastX = 0;
    let hovered = -1;
    let visible = true;
    let raf = 0;
    const start = performance.now();
    const isDark = () => document.documentElement.classList.contains('dark');

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      W = rect.width;
      H = rect.height;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (wide.matches) {
        cx = W * 0.79;
        cy = H * 0.42;
        R = Math.min(H * 0.3, W * 0.18);
      } else {
        cx = W * 0.5;
        cy = H * 0.5;
        R = Math.min(W * 0.36, H * 0.38);
      }
    };

    // Projected node positions from the last frame (for hit-testing).
    const nodeScreen = nodes.map(() => ({ x: 0, y: 0, front: false }));

    const draw = (now: number) => {
      const t = reduce ? 0 : (now - start) / 1000;
      const intro = reduce ? 1 : easeOutCubic(Math.min(1, t / 2.0));
      const dark = isDark();
      const pal = dark ? DARK_PALETTE : LIGHT_PALETTE;

      if (!reduce) {
        if (!dragging) {
          yaw += 0.0018 + spin;
          spin *= 0.95;
        }
        const tY = mouse.inside ? mouse.nx * 0.45 : 0;
        const tP = mouse.inside ? mouse.ny * 0.3 : 0;
        tiltYaw += (tY - tiltYaw) * 0.05;
        tiltPitch += (tP - tiltPitch) * 0.05;
      }
      const yw = yaw + tiltYaw;
      const pt = -0.28 + tiltPitch;
      const cyw = Math.cos(yw);
      const syw = Math.sin(yw);
      const cp = Math.cos(pt);
      const sp = Math.sin(pt);

      // rotate + project a unit-sphere point scaled by `scale`
      const proj = (x: number, y: number, z: number, scale: number) => {
        const x1 = x * cyw + z * syw;
        const z1 = -x * syw + z * cyw;
        const y1 = y * cp - z1 * sp;
        const z2 = y * sp + z1 * cp;
        const Z = z2 * R * scale;
        // Clamp so particles flying in from the front never invert or explode.
        const f = FOV / Math.max(FOV * 0.35, FOV + Z);
        return { sx: cx + x1 * R * scale * f, sy: cy + y1 * R * scale * f, z: z2, f };
      };

      ctx.clearRect(0, 0, W, H);
      ctx.globalCompositeOperation = dark ? 'lighter' : 'source-over';

      // --- particles --------------------------------------------------------
      const repelR = 120;
      for (let i = 0; i < N; i++) {
        const bx = base[i * 3];
        const by = base[i * 3 + 1];
        const bz = base[i * 3 + 2];
        const breathe =
          1 +
          0.11 * Math.sin(bx * 3.1 + t * 0.9) * Math.cos(by * 2.7 - t * 0.7) +
          0.05 * Math.sin(bz * 5.3 + t * 1.3);
        let x = bx * breathe;
        let y = by * breathe;
        let z = bz * breathe;
        if (intro < 1) {
          x = scatter[i * 3] + (x - scatter[i * 3]) * intro;
          y = scatter[i * 3 + 1] + (y - scatter[i * 3 + 1]) * intro;
          z = scatter[i * 3 + 2] + (z - scatter[i * 3 + 2]) * intro;
        }
        const p = proj(x, y, z, 1);
        let sx = p.sx;
        let sy = p.sy;
        if (mouse.inside && !reduce) {
          const dx = sx - mouse.x;
          const dy = sy - mouse.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < repelR * repelR && d2 > 0.01) {
            const d = Math.sqrt(d2);
            const push = (1 - d / repelR) * 34;
            sx += (dx / d) * push;
            sy += (dy / d) * push;
          }
        }
        const depth = (p.z + 1.2) / 2.4; // 0 = front, 1 = back
        const a = (dark ? 0.9 : 0.75) * (1 - Math.min(1, depth) * 0.8) * (0.35 + 0.65 * intro);
        if (a <= 0.02) continue;
        const c = paletteAt(pal, (bx + 1) * 0.35 + (by + 1) * 0.15 + seed[i] * 0.2);
        const size = Math.min(6, (0.7 + seed[i] * 1.3) * p.f);
        ctx.fillStyle = `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(sx, sy, size, 0, Math.PI * 2);
        ctx.fill();
      }

      if (intro < 0.6) {
        if (!reduce) raf = requestAnimationFrame(loop);
        return;
      }
      const sysAlpha = Math.min(1, (intro - 0.6) / 0.4);

      // --- edges + packets --------------------------------------------------
      ctx.lineWidth = 1;
      edges.forEach(([a, b], ei) => {
        const A = nodeDirs[a];
        const B = nodeDirs[b];
        const col = nodeRgb[a];
        ctx.beginPath();
        let frontness = 0;
        const STEPS = 22;
        for (let s = 0; s <= STEPS; s++) {
          const v = slerp(A, B, s / STEPS);
          const lift = 1.04 + Math.sin((s / STEPS) * Math.PI) * 0.05; // arc just above the surface
          const p = proj(v[0], v[1], v[2], lift);
          frontness += p.z < 0 ? 1 : 0;
          if (s === 0) ctx.moveTo(p.sx, p.sy);
          else ctx.lineTo(p.sx, p.sy);
        }
        frontness /= STEPS + 1;
        const ea = (0.1 + 0.3 * frontness) * sysAlpha * (hovered === a || hovered === b ? 2.2 : 1);
        ctx.strokeStyle = `rgba(${col[0]},${col[1]},${col[2]},${Math.min(0.9, ea).toFixed(3)})`;
        ctx.stroke();

        // packet
        const u = (t * 0.22 + edgeOffset[ei]) % 1;
        const v = slerp(A, B, u);
        const lift = 1.04 + Math.sin(u * Math.PI) * 0.05;
        const p = proj(v[0], v[1], v[2], lift);
        const pa = (p.z < 0 ? 0.95 : 0.35) * sysAlpha;
        ctx.fillStyle = `rgba(${col[0]},${col[1]},${col[2]},${(pa * 0.25).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(p.sx, p.sy, 6 * p.f, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = dark ? `rgba(255,255,255,${pa.toFixed(3)})` : `rgba(${col[0]},${col[1]},${col[2]},${pa.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(p.sx, p.sy, 2 * p.f, 0, Math.PI * 2);
        ctx.fill();
      });

      // --- nodes ------------------------------------------------------------
      ctx.globalCompositeOperation = 'source-over';
      const showLabels = W >= 640;
      nodes.forEach((n, k) => {
        const d = nodeDirs[k];
        const p = proj(d[0], d[1], d[2], 1.04);
        const front = p.z < 0.15;
        nodeScreen[k] = { x: p.sx, y: p.sy, front };
        const col = nodeRgb[k];
        const isHover = hovered === k;
        const na = (front ? 1 : 0.3) * sysAlpha;
        const pulse = reduce ? 0 : Math.sin(t * 2 + k) * 0.5 + 0.5;
        const r = (isHover ? 7 : 4.5) * p.f;

        ctx.fillStyle = `rgba(${col[0]},${col[1]},${col[2]},${(na * (0.14 + pulse * 0.1)).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(p.sx, p.sy, r * 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = `rgba(${col[0]},${col[1]},${col[2]},${na.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(p.sx, p.sy, r, 0, Math.PI * 2);
        ctx.fill();
        if (isHover) {
          ctx.strokeStyle = `rgba(${col[0]},${col[1]},${col[2]},0.9)`;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(p.sx, p.sy, r + 6, 0, Math.PI * 2);
          ctx.stroke();
        }

        if (showLabels && (front || isHover)) {
          ctx.font = `${isHover ? 600 : 500} ${isHover ? 13 : 11.5}px "JetBrains Mono", ui-monospace, monospace`;
          const label = isHover ? `${n.label} ↗` : n.label;
          const w = ctx.measureText(label).width;
          // Flip the label to the left of the node near the right edge.
          const tx = p.sx + r + 8 + w > W - 12 ? p.sx - r - 8 - w : p.sx + r + 8;
          const ty = p.sy + 4;
          if (isHover) {
            ctx.fillStyle = dark ? 'rgba(2,6,23,0.85)' : 'rgba(255,255,255,0.9)';
            ctx.beginPath();
            if (typeof ctx.roundRect === 'function') ctx.roundRect(tx - 6, ty - 14, w + 12, 20, 6);
            else ctx.rect(tx - 6, ty - 14, w + 12, 20); // Safari < 16
            ctx.fill();
          }
          ctx.fillStyle = dark
            ? `rgba(226,232,240,${(isHover ? 1 : 0.75 * na).toFixed(3)})`
            : `rgba(15,23,42,${(isHover ? 1 : 0.75 * na).toFixed(3)})`;
          ctx.fillText(label, tx, ty);
        }
      });

      if (!reduce) raf = requestAnimationFrame(loop);
    };

    function loop(now: number) {
      if (!visible || document.hidden) {
        raf = 0;
        return;
      }
      draw(now);
    }
    const kick = () => {
      if (!raf && visible && !document.hidden) raf = requestAnimationFrame(loop);
    };
    const redrawStatic = () => {
      if (reduce) requestAnimationFrame((n) => draw(n));
    };

    // --- interaction ----------------------------------------------------------
    const hitTest = () => {
      let best = -1;
      let bestD = 26 * 26;
      nodeScreen.forEach((s, k) => {
        if (!s.front) return;
        const dx = s.x - mouse.x;
        const dy = s.y - mouse.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < bestD) {
          bestD = d2;
          best = k;
        }
      });
      return best;
    };

    const onMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      mouse.x = e.clientX - rect.left;
      mouse.y = e.clientY - rect.top;
      mouse.inside = mouse.x >= 0 && mouse.y >= 0 && mouse.x <= W && mouse.y <= H;
      mouse.nx = (mouse.x - cx) / Math.max(1, W);
      mouse.ny = (mouse.y - cy) / Math.max(1, H);
      if (dragging) {
        const dx = e.clientX - lastX;
        lastX = e.clientX;
        dragDist += Math.abs(dx);
        yaw += dx * 0.006;
        spin = dx * 0.0009;
      }
      const h = mouse.inside ? hitTest() : -1;
      if (h !== hovered) {
        hovered = h;
        canvas.style.cursor = h >= 0 ? 'pointer' : dragging ? 'grabbing' : 'grab';
        redrawStatic();
      }
    };
    const onDown = (e: PointerEvent) => {
      dragging = true;
      dragDist = 0;
      lastX = e.clientX;
      canvas.style.cursor = 'grabbing';
    };
    const onUp = () => {
      if (!dragging) return;
      dragging = false;
      canvas.style.cursor = hovered >= 0 ? 'pointer' : 'grab';
    };
    const onClick = () => {
      if (dragDist > 6) return; // that was a drag, not a click
      const h = hitTest();
      if (h >= 0) go(nodes[h].href);
    };
    const onLeave = () => {
      mouse.inside = false;
      if (hovered !== -1) {
        hovered = -1;
        redrawStatic();
      }
    };

    resize();
    canvas.style.cursor = 'grab';
    const ro = new ResizeObserver(() => {
      resize();
      redrawStatic();
    });
    ro.observe(canvas);
    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      kick();
    });
    io.observe(canvas);
    const mo = new MutationObserver(redrawStatic); // theme switch
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    const onVis = () => kick();
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pointermove', onMove, { passive: true });
    canvas.addEventListener('pointerdown', onDown);
    window.addEventListener('pointerup', onUp);
    canvas.addEventListener('click', onClick);
    canvas.addEventListener('pointerleave', onLeave);
    wide.addEventListener?.('change', resize);

    if (reduce) redrawStatic();
    else kick();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      mo.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('click', onClick);
      canvas.removeEventListener('pointerleave', onLeave);
      wide.removeEventListener?.('change', resize);
    };
  }, [nodes, edges]);

  return (
    <>
      <canvas
        ref={canvasRef}
        className={className}
        style={{ touchAction: 'pan-y' }}
        aria-hidden="true"
      />
      {/* Same links for keyboard and screen-reader users. */}
      <nav aria-label="Explore projects" className="sr-only">
        <ul>
          {nodes.map((n) => (
            <li key={n.href + n.label}>
              <a href={n.href}>{n.label}</a>
            </li>
          ))}
        </ul>
      </nav>
    </>
  );
}
