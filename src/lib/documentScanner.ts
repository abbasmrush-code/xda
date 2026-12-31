/**
 * CamScanner-grade automatic document edge detection, line-intersection corner refinement,
 * confidence scoring, 4-point homography rectification, and adaptive shadow-removal whitening.
 * Pure client-side Canvas/TypeScript — runs fast and 100% offline.
 */

export interface NormalizedPoint {
  x: number; // 0..1 relative to source image width
  y: number; // 0..1 relative to source image height
}

/** Ordered strictly clockwise: [topLeft, topRight, bottomRight, bottomLeft]. */
export type DocumentQuad = [
  NormalizedPoint,
  NormalizedPoint,
  NormalizedPoint,
  NormalizedPoint,
];

export type ScanFilter = 'original' | 'premium' | 'bw';

export interface DetectionResult {
  quad: DocumentQuad;
  confidence: number; // 0..1
}

export const DEFAULT_MANUAL_QUAD: DocumentQuad = [
  { x: 0.06, y: 0.06 },
  { x: 0.94, y: 0.06 },
  { x: 0.94, y: 0.94 },
  { x: 0.06, y: 0.94 },
];

// ---------------------------------------------------------------------------
// Geometry Helpers
// ---------------------------------------------------------------------------

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function pointDist(a: NormalizedPoint, b: NormalizedPoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function cross(o: NormalizedPoint, a: NormalizedPoint, b: NormalizedPoint): number {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
}

export function sortQuadCorners(points: NormalizedPoint[]): DocumentQuad {
  const cx = points.reduce((sum, p) => sum + p.x, 0) / points.length;
  const cy = points.reduce((sum, p) => sum + p.y, 0) / points.length;
  const sorted = [...points].sort(
    (a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx)
  );
  // Rotate so top-left (smallest x + y) is index 0
  let tlIdx = 0;
  let minSum = Infinity;
  for (let i = 0; i < sorted.length; i += 1) {
    const s = sorted[i].x + sorted[i].y;
    if (s < minSum) {
      minSum = s;
      tlIdx = i;
    }
  }
  const rotated = sorted.map((_, i) => sorted[(tlIdx + i) % sorted.length]);
  return [rotated[0], rotated[1], rotated[2], rotated[3]];
}

export function quadArea(q: DocumentQuad): number {
  let area = 0;
  for (let i = 0; i < 4; i += 1) {
    const a = q[i];
    const b = q[(i + 1) % 4];
    area += a.x * b.y - b.x * a.y;
  }
  return Math.abs(area) / 2;
}

export function isConvexQuad(q: DocumentQuad): boolean {
  let sign = 0;
  for (let i = 0; i < 4; i += 1) {
    const c = cross(q[i], q[(i + 1) % 4], q[(i + 2) % 4]);
    if (Math.abs(c) < 1e-6) return false;
    const s = c > 0 ? 1 : -1;
    if (sign === 0) sign = s;
    else if (s !== sign) return false;
  }
  return true;
}

function interiorAngleDeg(prev: NormalizedPoint, cur: NormalizedPoint, next: NormalizedPoint): number {
  const ax = prev.x - cur.x;
  const ay = prev.y - cur.y;
  const bx = next.x - cur.x;
  const by = next.y - cur.y;
  const denom = Math.hypot(ax, ay) * Math.hypot(bx, by);
  if (denom < 1e-7) return 0;
  const cosA = Math.max(-1, Math.min(1, (ax * bx + ay * by) / denom));
  return (Math.acos(cosA) * 180) / Math.PI;
}

export function isValidDocumentQuad(q: DocumentQuad, minArea = 0.09, maxArea = 0.96): boolean {
  const area = quadArea(q);
  if (area < minArea || area > maxArea) return false;
  if (!isConvexQuad(q)) return false;
  for (let i = 0; i < 4; i += 1) {
    if (pointDist(q[i], q[(i + 1) % 4]) < 0.1) return false;
    const ang = interiorAngleDeg(q[(i + 3) % 4], q[i], q[(i + 1) % 4]);
    if (ang < 42 || ang > 142) return false;
  }
  return true;
}

/**
 * Smoothly interpolates two quads (used for jitter-free live camera tracking like CamScanner).
 */
export function smoothQuad(prev: DocumentQuad, next: DocumentQuad, alpha = 0.34): DocumentQuad {
  const out = next.map((pt, i) => ({
    x: prev[i].x + (pt.x - prev[i].x) * alpha,
    y: prev[i].y + (pt.y - prev[i].y) * alpha,
  }));
  return sortQuadCorners(out);
}

/**
 * Moves one full edge of the quad parallel to itself by delta (dx, dy) while keeping corners in [0,1].
 */
export function shiftQuadEdge(
  quad: DocumentQuad,
  edgeIdx: number,
  dx: number,
  dy: number
): DocumentQuad {
  const next: DocumentQuad = [
    { ...quad[0] },
    { ...quad[1] },
    { ...quad[2] },
    { ...quad[3] },
  ];
  const a = edgeIdx;
  const b = (edgeIdx + 1) % 4;
  next[a] = { x: clamp01(quad[a].x + dx), y: clamp01(quad[a].y + dy) };
  next[b] = { x: clamp01(quad[b].x + dx), y: clamp01(quad[b].y + dy) };
  return next;
}

/**
 * Andrew's Monotone Chain convex hull.
 */
function convexHull(points: NormalizedPoint[]): NormalizedPoint[] {
  if (points.length <= 3) return points;
  const pts = [...points].sort((a, b) => (a.x === b.x ? a.y - b.y : a.x - b.x));
  const lower: NormalizedPoint[] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop();
    }
    lower.push(p);
  }
  const upper: NormalizedPoint[] = [];
  for (let i = pts.length - 1; i >= 0; i -= 1) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop();
    }
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

/**
 * Perpendicular distance from point p to segment (a, b).
 */
function perpDist(p: NormalizedPoint, a: NormalizedPoint, b: NormalizedPoint): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-7) return pointDist(p, a);
  return Math.abs(dx * (a.y - p.y) - (a.x - p.x) * dy) / len;
}

/**
 * Simplifies a closed convex hull down to at most `maxVerts` dominant vertices by iteratively
 * dropping the vertex with the smallest triangle area contribution (Visvalingam-Whyatt).
 */
function simplifyHullToVerts(hull: NormalizedPoint[], maxVerts: number): NormalizedPoint[] {
  const poly = [...hull];
  while (poly.length > maxVerts) {
    let minArea = Infinity;
    let removeIdx = 0;
    const n = poly.length;
    for (let i = 0; i < n; i += 1) {
      const a = poly[(i + n - 1) % n];
      const b = poly[i];
      const c = poly[(i + 1) % n];
      const area = Math.abs(cross(a, b, c));
      if (area < minArea) {
        minArea = area;
        removeIdx = i;
      }
    }
    poly.splice(removeIdx, 1);
  }
  return poly;
}

/**
 * Finds the maximum-area quadrilateral formed by 4 vertices of a convex polygon.
 */
function maxAreaQuadFromHull(hull: NormalizedPoint[]): DocumentQuad | null {
  if (hull.length < 4) return null;
  const poly = simplifyHullToVerts(hull, 14);
  const n = poly.length;
  if (n === 4) {
    const q = sortQuadCorners(poly);
    return isValidDocumentQuad(q) ? q : null;
  }

  let bestArea = 0;
  let bestQuad: DocumentQuad | null = null;

  for (let i = 0; i < n - 3; i += 1) {
    for (let j = i + 1; j < n - 2; j += 1) {
      for (let k = j + 1; k < n - 1; k += 1) {
        for (let m = k + 1; m < n; m += 1) {
          const cand = sortQuadCorners([poly[i], poly[j], poly[k], poly[m]]);
          const a = quadArea(cand);
          if (a > bestArea && isValidDocumentQuad(cand)) {
            bestArea = a;
            bestQuad = cand;
          }
        }
      }
    }
  }
  return bestQuad;
}

// ---------------------------------------------------------------------------
// Image Processing Helpers
// ---------------------------------------------------------------------------

function boxBlur(src: Uint8Array, w: number, h: number, radius = 1): Uint8Array {
  const dst = new Uint8Array(w * h);
  for (let y = 0; y < h; y += 1) {
    const y0 = Math.max(0, y - radius);
    const y1 = Math.min(h - 1, y + radius);
    for (let x = 0; x < w; x += 1) {
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(w - 1, x + radius);
      let sum = 0;
      let count = 0;
      for (let ny = y0; ny <= y1; ny += 1) {
        const row = ny * w;
        for (let nx = x0; nx <= x1; nx += 1) {
          sum += src[row + nx];
          count += 1;
        }
      }
      dst[y * w + x] = Math.round(sum / count);
    }
  }
  return dst;
}

function morphOp(src: Uint8Array, w: number, h: number, mode: 'dilate' | 'erode'): Uint8Array {
  const dst = new Uint8Array(w * h);
  const want = mode === 'dilate' ? 1 : 0;
  for (let y = 0; y < h; y += 1) {
    const y0 = Math.max(0, y - 1);
    const y1 = Math.min(h - 1, y + 1);
    for (let x = 0; x < w; x += 1) {
      const x0 = Math.max(0, x - 1);
      const x1 = Math.min(w - 1, x + 1);
      let hit = false;
      for (let ny = y0; ny <= y1 && !hit; ny += 1) {
        const row = ny * w;
        for (let nx = x0; nx <= x1; nx += 1) {
          if (src[row + nx] === want) {
            hit = true;
            break;
          }
        }
      }
      dst[y * w + x] = mode === 'dilate' ? (hit ? 1 : 0) : hit ? 0 : 1;
    }
  }
  return dst;
}

/**
 * Morphological close (dilate then erode) to fill text gaps inside a paper mask,
 * followed by optional erode to break thin shadow bridges.
 */
function morphClose(src: Uint8Array, w: number, h: number): Uint8Array {
  return morphOp(morphOp(src, w, h, 'dilate'), w, h, 'erode');
}

function morphOpen(src: Uint8Array, w: number, h: number): Uint8Array {
  return morphOp(morphOp(src, w, h, 'erode'), w, h, 'dilate');
}

function computeOtsuThreshold(gray: Uint8Array): number {
  const hist = new Uint32Array(256);
  const total = gray.length;
  for (let i = 0; i < total; i += 1) hist[gray[i]] += 1;

  let sum = 0;
  for (let t = 0; t < 256; t += 1) sum += t * hist[t];

  let sumB = 0;
  let wB = 0;
  let maxVar = -1;
  let threshold = 128;

  for (let t = 0; t < 256; t += 1) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > maxVar) {
      maxVar = between;
      threshold = t;
    }
  }
  return threshold;
}

function keepLargestComponent(
  binary: Uint8Array,
  w: number,
  h: number
): Uint8Array | null {
  const total = w * h;
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  const labels = new Int32Array(total);
  let bestCount = 0;
  let bestId = -1;
  let currentId = 0;

  for (let idx = 0; idx < total; idx += 1) {
    if (binary[idx] === 0 || visited[idx]) continue;
    currentId += 1;
    let head = 0;
    let tail = 0;
    queue[tail++] = idx;
    visited[idx] = 1;
    labels[idx] = currentId;

    while (head < tail) {
      const cur = queue[head++];
      const x = cur % w;
      const y = (cur - x) / w;
      if (x > 0 && binary[cur - 1] && !visited[cur - 1]) {
        visited[cur - 1] = 1;
        labels[cur - 1] = currentId;
        queue[tail++] = cur - 1;
      }
      if (x < w - 1 && binary[cur + 1] && !visited[cur + 1]) {
        visited[cur + 1] = 1;
        labels[cur + 1] = currentId;
        queue[tail++] = cur + 1;
      }
      if (y > 0 && binary[cur - w] && !visited[cur - w]) {
        visited[cur - w] = 1;
        labels[cur - w] = currentId;
        queue[tail++] = cur - w;
      }
      if (y < h - 1 && binary[cur + w] && !visited[cur + w]) {
        visited[cur + w] = 1;
        labels[cur + w] = currentId;
        queue[tail++] = cur + w;
      }
    }

    if (tail > bestCount) {
      bestCount = tail;
      bestId = currentId;
    }
  }

  if (bestId === -1 || bestCount < total * 0.08 || bestCount > total * 0.96) {
    return null;
  }

  const out = new Uint8Array(total);
  for (let i = 0; i < total; i += 1) {
    if (labels[i] === bestId) out[i] = 1;
  }
  return out;
}

function extractMaskBoundaryPoints(mask: Uint8Array, w: number, h: number): NormalizedPoint[] {
  const pts: NormalizedPoint[] = [];
  for (let y = 0; y < h; y += 1) {
    const row = y * w;
    for (let x = 0; x < w; x += 1) {
      if (mask[row + x] === 0) continue;
      const isEdge =
        x === 0 ||
        y === 0 ||
        x === w - 1 ||
        y === h - 1 ||
        mask[row + x - 1] === 0 ||
        mask[row + x + 1] === 0 ||
        mask[row - w + x] === 0 ||
        mask[row + w + x] === 0;
      if (isEdge) {
        pts.push({ x: x / (w - 1), y: y / (h - 1) });
      }
    }
  }
  return pts;
}

// ---------------------------------------------------------------------------
// Robust Line Fitting & Intersection Refinement (CamScanner Secret Sauce)
// ---------------------------------------------------------------------------

interface Line2D {
  nx: number;
  ny: number;
  c: number; // nx*x + ny*y = c (unit normal)
}

/**
 * Fits a line ax + by = c to weighted 2D points using Total Least Squares (PCA eigen-vector).
 */
function fitWeightedLine(pts: Array<{ x: number; y: number; w: number }>): Line2D | null {
  if (pts.length < 4) return null;
  let wSum = 0;
  let mx = 0;
  let my = 0;
  for (const p of pts) {
    wSum += p.w;
    mx += p.w * p.x;
    my += p.w * p.y;
  }
  if (wSum < 1e-6) return null;
  mx /= wSum;
  my /= wSum;

  let cxx = 0;
  let cxy = 0;
  let cyy = 0;
  for (const p of pts) {
    const dx = p.x - mx;
    const dy = p.y - my;
    cxx += p.w * dx * dx;
    cxy += p.w * dx * dy;
    cyy += p.w * dy * dy;
  }

  // Normal corresponds to the eigenvector of the smallest eigenvalue
  const angle = 0.5 * Math.atan2(2 * cxy, cxx - cyy);
  // Direction vector = (cos a, sin a), Normal = (-sin a, cos a)
  const nx = -Math.sin(angle);
  const ny = Math.cos(angle);
  const c = nx * mx + ny * my;
  return { nx, ny, c };
}

function intersectLines(l1: Line2D, l2: Line2D): NormalizedPoint | null {
  const det = l1.nx * l2.ny - l2.nx * l1.ny;
  if (Math.abs(det) < 1e-5) return null;
  const x = (l1.c * l2.ny - l2.c * l1.ny) / det;
  const y = (l1.nx * l2.c - l2.nx * l1.c) / det;
  return { x, y };
}

/**
 * Refines each of the 4 quad edges by snapping to strong gradient pixels oriented perpendicular
 * to that edge (2-pass IRLS/trimmed least squares), then intersects the 4 straight lines.
 * Completely eliminates rounded corners, thumb notches, and jagged edges.
 */
function refineQuadWithEdgeLines(
  quad: DocumentQuad,
  gradMag: Uint8Array,
  gradX: Int16Array,
  gradY: Int16Array,
  w: number,
  h: number
): DocumentQuad {
  const fittedLines: Line2D[] = [];

  for (let e = 0; e < 4; e += 1) {
    const a = quad[e];
    const b = quad[(e + 1) % 4];
    const edgeDx = b.x - a.x;
    const edgeDy = b.y - a.y;
    const edgeLen = Math.hypot(edgeDx, edgeDy);
    if (edgeLen < 0.08) return quad;

    // Unit outward-ish normal of this edge
    const enx = -edgeDy / edgeLen;
    const eny = edgeDx / edgeLen;

    const samples = Math.max(24, Math.min(72, Math.round(edgeLen * Math.max(w, h) * 0.8)));
    const searchNorm = 0.042; // ±4.2% normal search band
    const collected: Array<{ x: number; y: number; w: number }> = [];

    // Ignore extreme 8% near each corner (avoids thumbs/rounded corners)
    for (let s = 0; s < samples; s += 1) {
      const t = 0.08 + (0.84 * s) / Math.max(1, samples - 1);
      const bx = a.x + edgeDx * t;
      const by = a.y + edgeDy * t;

      let bestWeight = 0;
      let bestX = bx;
      let bestY = by;

      const steps = 11;
      for (let k = -steps; k <= steps; k += 1) {
        const offset = (k / steps) * searchNorm;
        const px = Math.round((bx + enx * offset) * (w - 1));
        const py = Math.round((by + eny * offset) * (h - 1));
        if (px < 1 || py < 1 || px >= w - 1 || py >= h - 1) continue;
        const idx = py * w + px;
        const mag = gradMag[idx];
        if (mag < 16) continue;

        // Alignment: gradient vector should align with edge normal
        const gLen = Math.hypot(gradX[idx], gradY[idx]) || 1;
        const align = Math.abs((gradX[idx] * enx + gradY[idx] * eny) / gLen);
        if (align < 0.65) continue;

        // Slight preference for peaks near the initial edge
        const prox = 1 - 0.35 * Math.abs(k / steps);
        const weight = mag * align * align * prox;
        if (weight > bestWeight) {
          bestWeight = weight;
          bestX = px / (w - 1);
          bestY = py / (h - 1);
        }
      }

      if (bestWeight > 0) {
        collected.push({ x: bestX, y: bestY, w: bestWeight });
      }
    }

    if (collected.length < 8) {
      // Not enough crisp gradient evidence along this edge — keep initial edge line
      const initLine = fitWeightedLine([
        { x: a.x, y: a.y, w: 1 },
        { x: b.x, y: b.y, w: 1 },
        { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, w: 1 },
        { x: a.x * 0.7 + b.x * 0.3, y: a.y * 0.7 + b.y * 0.3, w: 1 },
      ]);
      if (!initLine) return quad;
      fittedLines.push(initLine);
      continue;
    }

    // Pass 1 line fit
    let line = fitWeightedLine(collected);
    if (!line) return quad;

    // Pass 2: trim outliers farther than median residual * 2.2
    const residuals = collected.map((p) => ({
      p,
      d: Math.abs(line!.nx * p.x + line!.ny * p.y - line!.c),
    }));
    const sortedDist = residuals.map((r) => r.d).sort((u, v) => u - v);
    const med = sortedDist[Math.floor(sortedDist.length / 2)] || 0.008;
    const maxAllowed = Math.max(0.012, med * 2.2);
    const inliers = residuals.filter((r) => r.d <= maxAllowed).map((r) => r.p);
    if (inliers.length >= 6) {
      const refined = fitWeightedLine(inliers);
      if (refined) line = refined;
    }
    fittedLines.push(line);
  }

  // Intersect adjacent lines: (line3∩line0=TL, line0∩line1=TR, line1∩line2=BR, line2∩line3=BL)
  const tl = intersectLines(fittedLines[3], fittedLines[0]);
  const tr = intersectLines(fittedLines[0], fittedLines[1]);
  const br = intersectLines(fittedLines[1], fittedLines[2]);
  const bl = intersectLines(fittedLines[2], fittedLines[3]);
  if (!tl || !tr || !br || !bl) return quad;

  // Clamp corners gently to frame bounds only if slightly outside
  const clamped = [tl, tr, br, bl].map((p) => ({
    x: clamp01(p.x),
    y: clamp01(p.y),
  }));
  const refinedQuad = sortQuadCorners(clamped);

  // Sanity guard: don't accept wild jumps away from original quad
  const maxCornerShift = Math.max(...refinedQuad.map((p, i) => pointDist(p, quad[i])));
  if (maxCornerShift > 0.14 || !isValidDocumentQuad(refinedQuad)) {
    return quad;
  }
  return refinedQuad;
}

// ---------------------------------------------------------------------------
// Composite CamScanner Confidence Scorer
// ---------------------------------------------------------------------------

function scoreQuadCandidate(
  quad: DocumentQuad,
  gray: Uint8Array,
  gradMag: Uint8Array,
  gradX: Int16Array,
  gradY: Int16Array,
  w: number,
  h: number
): number {
  if (!isValidDocumentQuad(quad)) return -1;

  // 1. Edge gradient support & alignment (0..1)
  let edgeHits = 0;
  let totalEdgeSamples = 0;
  let contrastSum = 0;
  let contrastCount = 0;

  for (let e = 0; e < 4; e += 1) {
    const a = quad[e];
    const b = quad[(e + 1) % 4];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len < 1e-4) continue;
    const enx = -dy / len;
    const eny = dx / len;

    // Determine which side points inward (toward centroid)
    const cx = (quad[0].x + quad[1].x + quad[2].x + quad[3].x) / 4;
    const cy = (quad[0].y + quad[1].y + quad[2].y + quad[3].y) / 4;
    const midX = (a.x + b.x) / 2;
    const midY = (a.y + b.y) / 2;
    const inwardSign = (cx - midX) * enx + (cy - midY) * eny >= 0 ? 1 : -1;
    const inX = enx * inwardSign;
    const inY = eny * inwardSign;

    const steps = 28;
    for (let s = 1; s < steps; s += 1) {
      const t = s / steps;
      const sx = a.x + dx * t;
      const sy = a.y + dy * t;
      totalEdgeSamples += 1;

      // Best aligned gradient within ±2px
      let foundEdge = 0;
      for (let off = -2; off <= 2; off += 1) {
        const px = Math.round(sx * (w - 1) + enx * off);
        const py = Math.round(sy * (h - 1) + eny * off);
        if (px < 1 || py < 1 || px >= w - 1 || py >= h - 1) continue;
        const idx = py * w + px;
        const mag = gradMag[idx];
        if (mag > 18) {
          const gLen = Math.hypot(gradX[idx], gradY[idx]) || 1;
          const align = Math.abs((gradX[idx] * enx + gradY[idx] * eny) / gLen);
          const score = Math.min(1, mag / 55) * align;
          if (score > foundEdge) foundEdge = score;
        }
      }
      edgeHits += foundEdge;

      // Inside vs outside brightness contrast (paper is usually brighter than desk)
      const ix = Math.round(sx * (w - 1) + inX * 6);
      const iy = Math.round(sy * (h - 1) + inY * 6);
      const ox = Math.round(sx * (w - 1) - inX * 6);
      const oy = Math.round(sy * (h - 1) - inY * 6);
      if (ix >= 0 && iy >= 0 && ix < w && iy < h && ox >= 0 && oy >= 0 && ox < w && oy < h) {
        contrastSum += Math.abs(gray[iy * w + ix] - gray[oy * w + ox]);
        contrastCount += 1;
      }
    }
  }

  const edgeSupport = totalEdgeSamples > 0 ? edgeHits / totalEdgeSamples : 0;
  const edgeContrast = contrastCount > 0 ? Math.min(1, contrastSum / contrastCount / 55) : 0;

  // 2. Area prior (favor 18%..88%)
  const area = quadArea(quad);
  const areaScore =
    area >= 0.18 && area <= 0.88
      ? 1
      : area < 0.18
        ? Math.max(0.2, area / 0.18)
        : Math.max(0.3, (1 - area) / 0.12);

  // 3. Rectangularity score (how close interior angles are to 90°)
  let angleErr = 0;
  for (let i = 0; i < 4; i += 1) {
    const ang = interiorAngleDeg(quad[(i + 3) % 4], quad[i], quad[(i + 1) % 4]);
    angleErr += Math.abs(90 - ang);
  }
  const rectScore = Math.max(0, 1 - angleErr / 160);

  return edgeSupport * 0.45 + edgeContrast * 0.25 + areaScore * 0.16 + rectScore * 0.14;
}

// ---------------------------------------------------------------------------
// Main Multi-Strategy Document Detector
// ---------------------------------------------------------------------------

/**
 * Runs multi-strategy CamScanner-grade document quadrilateral detection on an image/canvas/video.
 * Returns `{ quad, confidence }` or `null` if no clear document is detected.
 */
export function detectDocumentWithConfidence(
  source: HTMLImageElement | HTMLCanvasElement | HTMLVideoElement,
  maxSide = 360
): DetectionResult | null {
  const srcW =
    source instanceof HTMLVideoElement
      ? source.videoWidth
      : source instanceof HTMLImageElement
        ? source.naturalWidth || source.width
        : source.width;
  const srcH =
    source instanceof HTMLVideoElement
      ? source.videoHeight
      : source instanceof HTMLImageElement
        ? source.naturalHeight || source.height
        : source.height;
  if (srcW < 40 || srcH < 40) return null;

  const scale = Math.min(1, maxSide / Math.max(srcW, srcH));
  const w = Math.max(48, Math.round(srcW * scale));
  const h = Math.max(48, Math.round(srcH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(source, 0, 0, w, h);

  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;
  const total = w * h;

  const rawGray = new Uint8Array(total);
  const sat = new Uint8Array(total);
  for (let i = 0; i < total; i += 1) {
    const p = i * 4;
    const r = d[p];
    const g = d[p + 1];
    const b = d[p + 2];
    rawGray[i] = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    sat[i] = maxC === 0 ? 0 : Math.round(((maxC - minC) / maxC) * 255);
  }

  const gray = boxBlur(rawGray, w, h, 1);

  // Precompute Sobel gradients once for all strategies & refinement
  const gradX = new Int16Array(total);
  const gradY = new Int16Array(total);
  const gradMag = new Uint8Array(total);
  for (let y = 1; y < h - 1; y += 1) {
    for (let x = 1; x < w - 1; x += 1) {
      const idx = y * w + x;
      const gx =
        -gray[idx - w - 1] +
        gray[idx - w + 1] -
        2 * gray[idx - 1] +
        2 * gray[idx + 1] -
        gray[idx + w - 1] +
        gray[idx + w + 1];
      const gy =
        -gray[idx - w - 1] -
        2 * gray[idx - w] -
        gray[idx - w + 1] +
        gray[idx + w - 1] +
        2 * gray[idx + w] +
        gray[idx + w + 1];
      gradX[idx] = gx;
      gradY[idx] = gy;
      gradMag[idx] = Math.min(255, Math.round(Math.hypot(gx, gy) * 0.25));
    }
  }

  // Border statistics (color + luminance)
  let br = 0;
  let bg = 0;
  let bb = 0;
  let bLum = 0;
  let bCnt = 0;
  for (let x = 0; x < w; x += 2) {
    const topP = x * 4;
    const botP = ((h - 1) * w + x) * 4;
    br += d[topP] + d[botP];
    bg += d[topP + 1] + d[botP + 1];
    bb += d[topP + 2] + d[botP + 2];
    bLum += gray[x] + gray[(h - 1) * w + x];
    bCnt += 2;
  }
  for (let y = 0; y < h; y += 2) {
    const lP = y * w * 4;
    const rP = (y * w + w - 1) * 4;
    br += d[lP] + d[rP];
    bg += d[lP + 1] + d[rP + 1];
    bb += d[lP + 2] + d[rP + 2];
    bLum += gray[y * w] + gray[y * w + w - 1];
    bCnt += 2;
  }
  const mr = bCnt ? br / bCnt : 90;
  const mg = bCnt ? bg / bCnt : 90;
  const mb = bCnt ? bb / bCnt : 90;
  const meanBorderLum = bCnt ? bLum / bCnt : 110;

  const candidates: DocumentQuad[] = [];

  const pushQuadFromMask = (rawMask: Uint8Array) => {
    const cleaned = morphOpen(morphClose(rawMask, w, h), w, h);
    const largest = keepLargestComponent(cleaned, w, h);
    if (!largest) return;
    const boundary = extractMaskBoundaryPoints(largest, w, h);
    if (boundary.length < 16) return;
    const hull = convexHull(boundary);
    const rawQuad = maxAreaQuadFromHull(hull);
    if (!rawQuad) return;
    candidates.push(rawQuad);
    const refined = refineQuadWithEdgeLines(rawQuad, gradMag, gradX, gradY, w, h);
    candidates.push(refined);
  };

  // Strategy 1: Otsu luminance thresholding (bright paper vs darker desk)
  const otsuT = computeOtsuThreshold(gray);
  const otsuMask = new Uint8Array(total);
  for (let i = 0; i < total; i += 1) {
    if (gray[i] >= otsuT) otsuMask[i] = 1;
  }
  pushQuadFromMask(otsuMask);

  // Strategy 2: Border-relative luminance paper mask
  const hist = new Uint32Array(256);
  for (let i = 0; i < total; i += 1) hist[gray[i]] += 1;
  let acc = 0;
  let p90 = 220;
  for (let v = 0; v < 256; v += 1) {
    acc += hist[v];
    if (acc >= total * 0.9) {
      p90 = v;
      break;
    }
  }
  if (p90 - meanBorderLum > 18) {
    const thr = Math.min(235, Math.max(45, meanBorderLum + (p90 - meanBorderLum) * 0.42));
    const brightMask = new Uint8Array(total);
    for (let i = 0; i < total; i += 1) {
      if (gray[i] >= thr) brightMask[i] = 1;
    }
    pushQuadFromMask(brightMask);
  }

  // Strategy 3: Low-saturation paper mask (paper on wood/colored table even under shadows!)
  const paperMask = new Uint8Array(total);
  for (let i = 0; i < total; i += 1) {
    if (gray[i] > Math.max(70, meanBorderLum - 12) && sat[i] < 64) {
      paperMask[i] = 1;
    }
  }
  pushQuadFromMask(paperMask);

  // Strategy 4: Color distance from border mean
  const diffMask = new Uint8Array(total);
  for (let i = 0; i < total; i += 1) {
    const p = i * 4;
    if (Math.hypot(d[p] - mr, d[p + 1] - mg, d[p + 2] - mb) > 32) {
      diffMask[i] = 1;
    }
  }
  pushQuadFromMask(diffMask);

  // Strategy 5: High-gradient edge hull (fallback for low-contrast white-on-light-gray)
  const gHist = new Uint32Array(256);
  for (let i = 0; i < total; i += 1) gHist[gradMag[i]] += 1;
  let gAcc = 0;
  let eThr = 36;
  for (let v = 0; v < 256; v += 1) {
    gAcc += gHist[v];
    if (gAcc >= total * 0.91) {
      eThr = Math.max(20, v);
      break;
    }
  }
  const edgePts: NormalizedPoint[] = [];
  const bx = Math.max(3, Math.round(w * 0.025));
  const by = Math.max(3, Math.round(h * 0.025));
  for (let y = by; y < h - by; y += 1) {
    for (let x = bx; x < w - bx; x += 1) {
      if (gradMag[y * w + x] >= eThr) {
        edgePts.push({ x: x / (w - 1), y: y / (h - 1) });
      }
    }
  }
  if (edgePts.length >= 24) {
    const edgeHull = convexHull(edgePts);
    const edgeQuad = maxAreaQuadFromHull(edgeHull);
    if (edgeQuad) {
      candidates.push(edgeQuad);
      candidates.push(refineQuadWithEdgeLines(edgeQuad, gradMag, gradX, gradY, w, h));
    }
  }

  // Evaluate all candidates with CamScanner composite score
  let bestScore = -1;
  let bestQuad: DocumentQuad | null = null;
  for (const cand of candidates) {
    const s = scoreQuadCandidate(cand, gray, gradMag, gradX, gradY, w, h);
    if (s > bestScore) {
      bestScore = s;
      bestQuad = cand;
    }
  }

  if (!bestQuad || bestScore < 0.36) return null;

  // One final sanity check on distance from edge to avoid degenerate collapsed quads
  if (perpDist(bestQuad[0], bestQuad[1], bestQuad[2]) < 0.1) return null;

  return {
    quad: bestQuad,
    confidence: Math.min(1, Math.max(0, (bestScore - 0.2) / 0.72)),
  };
}

export function detectDocumentQuad(
  source: HTMLImageElement | HTMLCanvasElement | HTMLVideoElement
): DocumentQuad | null {
  return detectDocumentWithConfidence(source, 360)?.quad ?? null;
}

export async function detectDocumentQuadFromDataUrl(dataUrl: string): Promise<DocumentQuad | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        resolve(detectDocumentQuad(img));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

// ---------------------------------------------------------------------------
// 4-Point Homography Perspective Rectification
// ---------------------------------------------------------------------------

function solve8x8(A: number[][], b: number[]): number[] | null {
  const n = 8;
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col += 1) {
    let pivotRow = col;
    let maxVal = Math.abs(M[col][col]);
    for (let r = col + 1; r < n; r += 1) {
      const val = Math.abs(M[r][col]);
      if (val > maxVal) {
        maxVal = val;
        pivotRow = r;
      }
    }
    if (maxVal < 1e-10) return null;
    if (pivotRow !== col) {
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
    }

    const pivot = M[col][col];
    for (let c = col; c <= n; c += 1) M[col][c] /= pivot;

    for (let r = 0; r < n; r += 1) {
      if (r === col) continue;
      const factor = M[r][col];
      for (let c = col; c <= n; c += 1) {
        M[r][c] -= factor * M[col][c];
      }
    }
  }

  return M.map((row) => row[n]);
}

function computeHomography(
  dstW: number,
  dstH: number,
  srcPts: Array<{ x: number; y: number }>
): number[] | null {
  const dstPts = [
    { x: 0, y: 0 },
    { x: dstW, y: 0 },
    { x: dstW, y: dstH },
    { x: 0, y: dstH },
  ];

  const A: number[][] = [];
  const b: number[] = [];

  for (let i = 0; i < 4; i += 1) {
    const { x, y } = dstPts[i];
    const { x: u, y: v } = srcPts[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    b.push(v);
  }

  const h = solve8x8(A, b);
  if (!h) return null;
  return [...h, 1];
}

export function warpQuadToCanvas(
  img: HTMLImageElement,
  quad: DocumentQuad,
  maxDim = 1800
): HTMLCanvasElement {
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;

  const srcPts = quad.map((p) => ({
    x: clamp01(p.x) * (srcW - 1),
    y: clamp01(p.y) * (srcH - 1),
  }));

  const topW = Math.hypot(srcPts[1].x - srcPts[0].x, srcPts[1].y - srcPts[0].y);
  const botW = Math.hypot(srcPts[2].x - srcPts[3].x, srcPts[2].y - srcPts[3].y);
  const leftH = Math.hypot(srcPts[3].x - srcPts[0].x, srcPts[3].y - srcPts[0].y);
  const rightH = Math.hypot(srcPts[2].x - srcPts[1].x, srcPts[2].y - srcPts[1].y);

  let outW = Math.max(20, Math.round(Math.max(topW, botW)));
  let outH = Math.max(20, Math.round(Math.max(leftH, rightH)));
  const scale = Math.min(1, maxDim / Math.max(outW, outH));
  outW = Math.max(20, Math.round(outW * scale));
  outH = Math.max(20, Math.round(outH * scale));

  const sampleScale = Math.min(1, 2000 / Math.max(srcW, srcH));
  const sw = Math.max(2, Math.round(srcW * sampleScale));
  const sh = Math.max(2, Math.round(srcH * sampleScale));

  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = sw;
  srcCanvas.height = sh;
  const srcCtx = srcCanvas.getContext('2d', { willReadFrequently: true });
  if (!srcCtx) return srcCanvas;
  srcCtx.drawImage(img, 0, 0, sw, sh);
  const srcData = srcCtx.getImageData(0, 0, sw, sh).data;

  const scaledSrcPts = srcPts.map((p) => ({
    x: (p.x / (srcW - 1)) * (sw - 1),
    y: (p.y / (srcH - 1)) * (sh - 1),
  }));

  const H = computeHomography(outW - 1, outH - 1, scaledSrcPts);
  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW;
  outCanvas.height = outH;
  const outCtx = outCanvas.getContext('2d');
  if (!outCtx) return outCanvas;

  if (!H) {
    outCtx.drawImage(img, 0, 0, outW, outH);
    return outCanvas;
  }

  const outImg = outCtx.createImageData(outW, outH);
  const dst = outImg.data;
  const [h0, h1, h2, h3, h4, h5, h6, h7, h8] = H;

  for (let y = 0; y < outH; y += 1) {
    for (let x = 0; x < outW; x += 1) {
      const denom = h6 * x + h7 * y + h8;
      const sx = (h0 * x + h1 * y + h2) / denom;
      const sy = (h3 * x + h4 * y + h5) / denom;
      const outIdx = (y * outW + x) * 4;

      if (sx < 0 || sy < 0 || sx >= sw - 1 || sy >= sh - 1) {
        dst[outIdx] = 255;
        dst[outIdx + 1] = 255;
        dst[outIdx + 2] = 255;
        dst[outIdx + 3] = 255;
        continue;
      }

      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      const fx = sx - x0;
      const fy = sy - y0;
      const x1 = x0 + 1;
      const y1 = y0 + 1;

      const i00 = (y0 * sw + x0) * 4;
      const i10 = (y0 * sw + x1) * 4;
      const i01 = (y1 * sw + x0) * 4;
      const i11 = (y1 * sw + x1) * 4;

      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;

      dst[outIdx] = Math.round(
        srcData[i00] * w00 + srcData[i10] * w10 + srcData[i01] * w01 + srcData[i11] * w11
      );
      dst[outIdx + 1] = Math.round(
        srcData[i00 + 1] * w00 + srcData[i10 + 1] * w10 + srcData[i01 + 1] * w01 + srcData[i11 + 1] * w11
      );
      dst[outIdx + 2] = Math.round(
        srcData[i00 + 2] * w00 + srcData[i10 + 2] * w10 + srcData[i01 + 2] * w01 + srcData[i11 + 2] * w11
      );
      dst[outIdx + 3] = 255;
    }
  }

  outCtx.putImageData(outImg, 0, 0);
  return outCanvas;
}

// ---------------------------------------------------------------------------
// CamScanner "Magic Color" Adaptive Shadow-Removal Scan Filters
// ---------------------------------------------------------------------------

/**
 * Estimates smooth background illumination via a downscaled box-blurred canvas and divides it out
 * so shadows cast by hands or lamps vanish cleanly (CamScanner Magic Color effect).
 */
function buildIlluminationMap(canvas: HTMLCanvasElement): Uint8ClampedArray | null {
  const bw = Math.max(16, Math.round(canvas.width / 16));
  const bh = Math.max(16, Math.round(canvas.height / 16));
  const small = document.createElement('canvas');
  small.width = bw;
  small.height = bh;
  const sctx = small.getContext('2d', { willReadFrequently: true });
  if (!sctx) return null;
  sctx.drawImage(canvas, 0, 0, bw, bh);

  // Blur background map heavily
  const blur = document.createElement('canvas');
  blur.width = bw;
  blur.height = bh;
  const bctx = blur.getContext('2d', { willReadFrequently: true });
  if (!bctx) return null;
  bctx.filter = 'blur(4px)';
  bctx.drawImage(small, 0, 0);

  // Upscale back smoothly
  const full = document.createElement('canvas');
  full.width = canvas.width;
  full.height = canvas.height;
  const fctx = full.getContext('2d', { willReadFrequently: true });
  if (!fctx) return null;
  fctx.drawImage(blur, 0, 0, canvas.width, canvas.height);
  return fctx.getImageData(0, 0, canvas.width, canvas.height).data;
}

/**
 * Fast 3×3 unsharp mask sharpening pass to make text, fine lines, and stamps razor-sharp
 * in Premium HD mode without introducing halo artifacts.
 */
function applyUnsharpMask(d: Uint8ClampedArray, w: number, h: number, amount = 0.68): void {
  const src = new Uint8ClampedArray(d);
  for (let y = 1; y < h - 1; y += 1) {
    const row = y * w;
    for (let x = 1; x < w - 1; x += 1) {
      const idx = (row + x) * 4;
      for (let c = 0; c < 3; c += 1) {
        const center = src[idx + c];
        const avg =
          (src[idx - w * 4 + c] +
            src[idx + w * 4 + c] +
            src[idx - 4 + c] +
            src[idx + 4 + c] +
            src[idx - w * 4 - 4 + c] +
            src[idx - w * 4 + 4 + c] +
            src[idx + w * 4 - 4 + c] +
            src[idx + w * 4 + 4 + c]) *
          0.125;
        const diff = center - avg;
        // Skip tiny sensor grain (noise gate = 3)
        if (Math.abs(diff) > 3) {
          const val = center + diff * amount;
          d[idx + c] = val < 0 ? 0 : val > 255 ? 255 : Math.round(val);
        }
      }
    }
  }
}

export function applyScanFilterToCanvas(canvas: HTMLCanvasElement, filter: ScanFilter): void {
  if (filter === 'original') return;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;

  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = imgData.data;

  if (filter === 'premium') {
    const bg = buildIlluminationMap(canvas);
    for (let i = 0; i < d.length; i += 4) {
      let r = d[i];
      let g = d[i + 1];
      let b = d[i + 2];

      if (bg) {
        // 1. Adaptive illumination division removes shadows for pure uniform paper
        const refR = Math.max(55, bg[i] * 1.04);
        const refG = Math.max(55, bg[i + 1] * 1.04);
        const refB = Math.max(55, bg[i + 2] * 1.04);
        r = (r / refR) * 250;
        g = (g / refG) * 250;
        b = (b / refB) * 250;
      }

      // 2. Ultra-crisp HD tone curve + clean white-point snap
      r = (r - 132) * 1.48 + 154;
      g = (g - 132) * 1.48 + 154;
      b = (b - 132) * 1.48 + 154;

      // 3. Gentle ink/stamp vibrance boost so blue pens & red stamps stay vivid
      const avg = (r + g + b) / 3;
      const satBoost = 1.18;
      r = avg + (r - avg) * satBoost;
      g = avg + (g - avg) * satBoost;
      b = avg + (b - avg) * satBoost;

      // Pure white snap for clean paper backgrounds
      if (r > 232 && g > 232 && b > 232) {
        r = 255;
        g = 255;
        b = 255;
      }

      d[i] = r < 0 ? 0 : r > 255 ? 255 : Math.round(r);
      d[i + 1] = g < 0 ? 0 : g > 255 ? 255 : Math.round(g);
      d[i + 2] = b < 0 ? 0 : b > 255 ? 255 : Math.round(b);
    }

    // 4. Precision unsharp mask sharpening for razor-sharp letters & diacritics
    applyUnsharpMask(d, canvas.width, canvas.height, 0.72);
  } else if (filter === 'bw') {
    const bg = buildIlluminationMap(canvas);
    for (let i = 0; i < d.length; i += 4) {
      const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      const bgLum = bg ? Math.max(55, 0.299 * bg[i] + 0.587 * bg[i + 1] + 0.114 * bg[i + 2]) : 195;
      const out = lum > bgLum * 0.79 ? 255 : 0;
      d[i] = out;
      d[i + 1] = out;
      d[i + 2] = out;
    }
  }

  ctx.putImageData(imgData, 0, 0);
}
