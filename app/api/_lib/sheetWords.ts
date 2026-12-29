// What Gemini read off pictures of lines of music, made safe to use: one list
// of rows a picture, in the order they were asked (see read-sheet-words). In a
// file of its own because a route may export nothing but its handlers, and
// tools/songsheet-scan-harness.js runs it.

export type Piece = { w: string; x: number };
export type Row = { kind: string; y: number; verse?: string; pieces: Piece[] };

export function linesOf(raw: unknown, count: number): Row[][] {
  const out: Row[][] = Array.from({ length: count }, () => []);
  const lines = raw && typeof raw === 'object' && Array.isArray((raw as { lines?: unknown }).lines) ? (raw as { lines: unknown[] }).lines : [];
  lines.forEach((l, i) => {
    const q = (l || {}) as { n?: unknown; rows?: unknown };
    const n = Number.isInteger(q.n) ? (q.n as number) - 1 : i;
    if (n < 0 || n >= count || !Array.isArray(q.rows)) return;
    (q.rows as Row[]).slice(0, 24).forEach((r) => {
      const pieces = (r && Array.isArray(r.pieces) ? r.pieces : [])
        .filter((p) => p && typeof p.w === 'string' && p.w.trim() && Number.isFinite(p.x))
        .slice(0, 120)
        .map((p) => ({ w: p.w.trim().slice(0, 40), x: Math.max(0, Math.min(1000, p.x)) }));
      if (!pieces.length || !Number.isFinite(r.y)) return;
      out[n].push({
        kind: r.kind === 'chords' || r.kind === 'playing' || r.kind === 'title' ? r.kind : 'lyrics',
        y: Math.max(0, Math.min(1000, r.y)),
        ...(r.verse ? { verse: String(r.verse).slice(0, 12) } : {}),
        pieces,
      });
    });
  });
  return out;
}
