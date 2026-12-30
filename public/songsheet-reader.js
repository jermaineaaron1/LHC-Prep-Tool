// Reads a songsheet: a picture of printed music in, its notes out.
//
// Runs in the browser (in a Worker) and in Node, on nothing but arrays, so a
// songsheet never has to leave the device to be read and there is no limit to
// how many are. Loaded only when somebody scans one.
//
// read(gray, w, h) -> { systems: [...] }. Everything below works at one size:
// the picture is resampled so that two lines of a staff are S apart, straight
// up, and each staff is then flattened into a strip of its own with its lines
// dead level, however the page was held or curled. After that a note's height
// IS its pitch, which is what the rest rests on.
(function (root) {
  'use strict';
  var S = 16;                 // a staff space, in working pixels
  var UP = 7, DOWN = 7;       // how many spaces of the page a strip keeps over and under its staff

  // ---------- the picture ----------
  // How dark each point is against the paper round it: 0 paper, 1 ink.
  function darkness(g, w, h) {
    var B = Math.max(8, Math.round(Math.min(w, h) / 90)), bw = Math.ceil(w / B), bh = Math.ceil(h / B), bg = new Float32Array(bw * bh), x, y, i;
    var hist = new Uint32Array(256);
    for (var by = 0; by < bh; by++) for (var bx = 0; bx < bw; bx++) {
      hist.fill(0); var n = 0;
      for (y = by * B; y < Math.min(h, by * B + B); y++) for (x = bx * B; x < Math.min(w, bx * B + B); x++) { hist[g[y * w + x]]++; n++; }
      var need = n * 0.25, v = 255; while (v > 0 && (need -= hist[v]) > 0) v--;
      bg[by * bw + bx] = v;
    }
    // The paper is what is light over a wide area: a big note or a beam in a
    // block must not pass for grey paper.
    bg = maxBlur(bg, bw, bh, 2); bg = boxBlur(bg, bw, bh, 2);
    var top = 0; for (i = 0; i < bg.length; i++) if (bg[i] > top) top = bg[i];
    var out = new Float32Array(w * h);
    for (y = 0; y < h; y++) {
      var fy = Math.min(bh - 1.001, Math.max(0, (y + .5) / B - .5)), y0 = fy | 0, ty = fy - y0;
      for (x = 0; x < w; x++) {
        var fx = Math.min(bw - 1.001, Math.max(0, (x + .5) / B - .5)), x0 = fx | 0, tx = fx - x0;
        var a = y0 * bw + x0, b1 = bw > 1 ? 1 : 0, b2 = bh > 1 ? bw : 0;
        var p = (bg[a] * (1 - tx) + bg[a + b1] * tx) * (1 - ty) + (bg[a + b2] * (1 - tx) + bg[a + b2 + b1] * tx) * ty;
        // Off the paper altogether (the table a page was photographed on).
        out[y * w + x] = p < top * 0.35 ? 0 : Math.max(0, 1 - g[y * w + x] / Math.max(1, p));
      }
    }
    return out;
  }
  function boxBlur(a, w, h, r) {
    var t = new Float32Array(a.length), o = new Float32Array(a.length), x, y, k;
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) { var s = 0, n = 0; for (k = -r; k <= r; k++) { var q = x + k; if (q >= 0 && q < w) { s += a[y * w + q]; n++; } } t[y * w + x] = s / n; }
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) { var s2 = 0, n2 = 0; for (k = -r; k <= r; k++) { var q2 = y + k; if (q2 >= 0 && q2 < h) { s2 += t[q2 * w + x]; n2++; } } o[y * w + x] = s2 / n2; }
    return o;
  }
  function maxBlur(a, w, h, r) {
    var t = new Float32Array(a.length), o = new Float32Array(a.length), x, y, k, m, q;
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) { m = 0; for (k = -r; k <= r; k++) { q = x + k; if (q >= 0 && q < w && a[y * w + q] > m) m = a[y * w + q]; } t[y * w + x] = m; }
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) { m = 0; for (k = -r; k <= r; k++) { q = y + k; if (q >= 0 && q < h && t[q * w + x] > m) m = t[q * w + x]; } o[y * w + x] = m; }
    return o;
  }
  function pct(arr, p) { var a = Array.prototype.slice.call(arr).sort(function (x, y) { return x - y; }); return a.length ? a[Math.max(0, Math.min(a.length - 1, Math.round(p * (a.length - 1))))] : 0; }

  // How far apart the lines of a staff are, in the picture's own pixels: down
  // every column, the commonest distance from one thin black run to the next.
  function lineGap(d, w, h) {
    var best = null;
    [0.3, 0.2, 0.42].forEach(function (th) {
      var hist = new Float64Array(140);
      for (var x = 2; x < w - 2; x += 2) {
        var run = 0, start = -1, prev = -1, prevLen = 0;
        for (var y = 0; y <= h; y++) {
          var on = y < h && d[y * w + x] > th;
          if (on) { if (!run) start = y; run++; }
          else if (run) {
            if (prev >= 0) { var gap = start - prev; if (gap < 140 && run < gap * .5 && prevLen < gap * .5 && Math.abs(run - prevLen) <= Math.max(1, .4 * run)) hist[gap]++; }
            prev = start; prevLen = run; run = 0;
          }
        }
      }
      var top = 0, at = 0;
      for (var k = 5; k < 138; k++) { var v = hist[k - 1] * .6 + hist[k] + hist[k + 1] * .6; if (v > top) { top = v; at = k; } }
      if (!at) return;
      var sw = 0, sv = 0; for (var q = at - 2; q <= at + 2; q++) { sw += hist[q]; sv += hist[q] * q; }
      if (!best || top > best.top * 1.3) best = { top: top, gap: sv / sw };
    });
    return best && best.top > w * .4 ? best.gap : 0;
  }
  // Points on something thin and flat: a black run down the column no thicker
  // than a line of the staff.
  function thin(d, w, h, th, most) {
    var o = new Uint8Array(w * h);
    for (var x = 0; x < w; x++) {
      var run = 0;
      for (var y = 0; y <= h; y++) {
        if (y < h && d[y * w + x] > th) run++;
        else { if (run && run <= most) { var m = y - 1 - ((run - 1) >> 1); o[m * w + x] = 1; if (!(run & 1)) o[(m) * w + x] = 1; } run = 0; }
      }
    }
    return o;
  }
  // The slope the page leans at: the one that piles the thin points up into
  // the fewest rows.
  function lean(t, w, h) {
    var pts = [], x, y;
    for (x = 0; x < w; x += 3) for (y = 0; y < h; y++) if (t[y * w + x]) pts.push(x, y);
    var best = 0, top = -1, step;
    function score(sl) { var H = new Float32Array(h + 600), s = 0; for (var i = 0; i < pts.length; i += 2) { var r = Math.round(pts[i + 1] - (pts[i] - w / 2) * sl) + 300; if (r >= 0 && r < H.length) H[r]++; } for (var j = 0; j < H.length; j++) s += H[j] * H[j]; return s; }
    for (step = -12; step <= 12; step++) { var v = score(step * .01); if (v > top) { top = v; best = step * .01; } }
    var c = best; for (step = -5; step <= 5; step++) { var v2 = score(c + step * .002); if (v2 > top) { top = v2; best = c + step * .002; } }
    return best;
  }
  function sample(d, w, h, fx, fy) {
    if (fx < 0 || fy < 0 || fx > w - 1 || fy > h - 1) return 0;
    var x0 = Math.min(w - 2, fx | 0), y0 = Math.min(h - 2, fy | 0), tx = fx - x0, ty = fy - y0, a = y0 * w + x0;
    return (d[a] * (1 - tx) + d[a + 1] * tx) * (1 - ty) + (d[a + w] * (1 - tx) + d[a + w + 1] * tx) * ty;
  }
  // The page at the working size and level.
  function level(d, w, h, k, sl) {
    var c = Math.cos(Math.atan(sl)), s = Math.sin(Math.atan(sl)), W = Math.round(w * k), H = Math.round(h * k), o = new Float32Array(W * H), n = k < .75 ? 2 : 1;
    for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) {
      var v = 0;
      for (var a = 0; a < n; a++) for (var b = 0; b < n; b++) {
        var u = (x + (a + .5) / n) / k - .5 - w / 2, q = (y + (b + .5) / n) / k - .5 - h / 2;
        v += sample(d, w, h, u * c - q * s + w / 2, u * s + q * c + h / 2);
      }
      o[y * W + x] = v / (n * n);
    }
    return { d: o, w: W, h: H, k: k, c: c, s: s, w0: w, h0: h,
      back: function (X, Y) { var u = X / k - w / 2, q = Y / k - h / 2; return [u * c - q * s + w / 2, u * s + q * c + h / 2]; } };
  }

  // Sliding least or most over a window of n, along rows (dx 1) or down columns.
  function slide(a, w, h, n, down, most) {
    var o = new Float32Array(a.length), len = down ? h : w, rows = down ? w : h, st = down ? w : 1, r = n >> 1, q = new Int32Array(len + 1);
    for (var i = 0; i < rows; i++) {
      var b = down ? i : i * w, hd = 0, tl = 0, k = 0;
      for (var j = 0; j < len; j++) {
        for (; k <= Math.min(len - 1, j + r); k++) { var v = a[b + k * st]; while (tl > hd && (most ? a[b + q[tl - 1] * st] <= v : a[b + q[tl - 1] * st] >= v)) tl--; q[tl++] = k; }
        while (q[hd] < j - r) hd++;
        o[b + j * st] = a[b + q[hd] * st];
      }
    }
    return o;
  }
  // A stamp across the page, a stain, a shadow: grey over a wider patch than
  // anything printed is black. Taken off, what is printed through it stays.
  function unstamp(P) {
    var n = Math.round(S * 1.75) | 1, m = slide(slide(P.d, P.w, P.h, n, false, false), P.w, P.h, n, true, false);
    m = slide(slide(m, P.w, P.h, n, false, true), P.w, P.h, n, true, true);
    for (var i = 0; i < m.length; i++) if (m[i] > .06) { var b = Math.min(.9, m[i] * 1.04); P.d[i] = Math.max(0, (P.d[i] - b) / (1 - b)) * (b > .8 ? .5 : 1); }
  }

  // ---------- the staves ----------
  // Five level lines S apart, followed across the page as they bend. A path
  // may start and stop anywhere: it is worth what its columns score over a
  // bar, so it ends where the lines do.
  var CW = 8;
  // Two pages photographed at once: the gutter is the widest band of columns
  // inside the music with no staff anywhere down it, with a good deal of
  // staff on either side. Nothing is read across it -- staves, lines of music
  // and bars all stop at it -- or one page's staff runs on into the other's
  // and two songs are read as one (2026-12-29).
  function gutter(any, nc) {
    var a = 0, z = nc - 1, i, j, at = -1, best = 0, wide = 0, n = 0, pre = new Int32Array(nc + 1);
    while (a < nc && !any[a]) a++;
    while (z > a && !any[z]) z--;
    if (z - a < 24) return -1;
    for (i = 0; i < nc; i++) { pre[i + 1] = pre[i] + (any[i] ? 1 : 0); }
    n = pre[z + 1] - pre[a];
    // The run that SPLITS best, not the widest: a photograph has blank bands
    // at its edges too, and whatever else was on the table beside the book.
    for (i = a; i <= z; i = j) {
      if (any[i]) { j = i + 1; continue; }
      for (j = i; j <= z && !any[j]; j++);
      if ((j - i) * CW < 6 * S) continue;
      var m = i + ((j - i) >> 1), l = pre[m] - pre[a], r = n - l, w = Math.min(l, r);
      if (w > best || (w === best && j - i > wide)) { best = w; wide = j - i; at = m; }
    }
    return at >= 0 && best > n * .2 ? at : -1;
  }
  function staves(P, th) {
    var t = thin(P.d, P.w, P.h, th, Math.round(S * .42)), w = P.w, h = P.h, nc = Math.floor(w / CW), x, y, c;
    // How much line there is near each row, a block of columns at a time.
    var L = new Float32Array(nc * h);
    for (c = 0; c < nc; c++) for (y = 0; y < h; y++) { var n = 0; for (x = c * CW; x < c * CW + CW; x++) n += t[y * w + x]; L[c * h + y] = n / CW; }
    var L2 = new Float32Array(nc * h);
    for (c = 0; c < nc; c++) for (y = 1; y < h - 1; y++) L2[c * h + y] = Math.min(1, L[c * h + y] + L[c * h + y - 1] * .8 + L[c * h + y + 1] * .8);
    var gaps = [S * .9, S * .95, S, S * 1.05, S * 1.1], sc = new Float32Array(nc * h), sg = new Uint8Array(nc * h);
    for (c = 0; c < nc; c++) for (y = 1; y < h - S * 4.5; y++) {
      var top = -1, at = 2;
      for (var g = 0; g < gaps.length; g++) {
        var s = 0, miss = 0, vs = 0;
        for (var k = 0; k < 5; k++) { var v = L2[c * h + Math.round(y + k * gaps[g])]; s += v; if (v < .25) miss++; if (k < 4) vs += L2[c * h + Math.round(y + (k + .5) * gaps[g])]; }
        s = s / 5 - vs / 4 * .35 - (miss > 1 ? .12 * (miss - 1) : 0);
        if (s > top) { top = s; at = g; }
      }
      sc[c * h + y] = top; sg[c * h + y] = at;
    }
    // Is there a staff anywhere down this column? (what the gutter is read from)
    var any = new Uint8Array(nc);
    for (c = 0; c < nc; c++) for (y = 1; y < h - S * 4.5; y++) if (sc[c * h + y] > .55) { any[c] = 1; break; }
    var OFF = .34, V = new Float32Array(nc * h), from = new Int8Array(nc * h);
    function find(cA, cB, side) {
      var out = [];
      for (var turn = 0; turn < 40; turn++) {
        V.fill(0, cA * h, cB * h); from.fill(9, cA * h, cB * h);
        var bestV = 0, bc = -1, byy = -1;
        for (c = cA; c < cB; c++) for (y = 2; y < h - 2; y++) {
          var i = c * h + y, b = 0, f = 9;
          if (c > cA) for (var e = -2; e <= 2; e++) { var pv = V[i - h + e] - Math.abs(e) * .04; if (pv > b) { b = pv; f = e; } }
          var val = b + sc[i] - OFF; if (val < 0) { val = 0; f = 9; }
          V[i] = val; from[i] = f; if (val > bestV) { bestV = val; bc = c; byy = y; }
        }
        if (bestV < 12) break;
        var path = [], cy = byy; c = bc;
        while (c >= cA) { var q = c * h + cy; path.unshift([c, cy, gaps[sg[q]]]); var ff = from[q]; if (ff === 9 || V[q] <= 0) break; cy += ff; c--; }
        // Nothing else is looked for where this one is.
        path.forEach(function (p) { for (var yy = Math.max(0, Math.round(p[1] - S * 4.6)); yy <= Math.min(h - 1, Math.round(p[1] + S * 4.6)); yy++) sc[p[0] * h + yy] = -1; });
        if (path.length * CW < S * 14) continue;
        var st = settle(path, L2, h, bestV / path.length); st.side = side; out.push(st);
      }
      return out;
    }
    var cut = gutter(any, nc);
    P.cut = cut < 0 ? -1 : cut * CW;
    var out = cut < 0 ? find(0, nc, 0) : find(0, cut, 0).concat(find(cut, nc, 1));
    out.sort(function (a, b) { return (a.side - b.side) || (a.mid - b.mid); });
    // A staff's own stray copies (a beam and four lines) are short and score
    // less than their neighbours.
    var wide = pct(out.map(function (s) { return s.x1 - s.x0; }), .5);
    return out.filter(function (s) { return s.x1 - s.x0 > wide * .3; });
  }
  // The path's top line and spacing at each block, put right to a fraction of
  // a pixel and smoothed: paper bends, it does not jump.
  function settle(path, L, h, score) {
    var ys = [], gs = [], i, k;
    path.forEach(function (p) {
      var best = -1, by = p[1], bg = p[2];
      for (var dy = -1.5; dy <= 1.5; dy += .5) for (var g = S * .88; g <= S * 1.13; g += S * .02) { var s = 0; for (k = 0; k < 5; k++) { var r = p[1] + dy + k * g, a = Math.floor(r), t = r - a; s += (L[p[0] * h + a] || 0) * (1 - t) + (L[p[0] * h + a + 1] || 0) * t; } if (s > best) { best = s; by = p[1] + dy; bg = g; } }
      ys.push(by); gs.push(bg);
    });
    function smooth(a, r) { return a.map(function (_, i) { var v = a.slice(Math.max(0, i - r), i + r + 1).sort(function (x, y) { return x - y; }); return v[v.length >> 1]; }); }
    function line(a, r) { return a.map(function (_, i) { var n = 0, sx = 0, sy = 0, sxx = 0, sxy = 0; for (var j = Math.max(0, i - r); j <= Math.min(a.length - 1, i + r); j++) { n++; sx += j; sy += a[j]; sxx += j * j; sxy += j * a[j]; } var den = n * sxx - sx * sx, b = den ? (n * sxy - sx * sy) / den : 0; return (sy - b * sx) / n + b * i; }); }
    gs = line(smooth(gs, 12), 24); ys = line(smooth(ys, 4), 8);
    var st = { c0: path[0][0], ys: ys, gs: gs, x0: path[0][0] * CW, x1: (path[path.length - 1][0] + 1) * CW, score: score };
    st.at = function (x) { var ys = st.ys, gs = st.gs, f = Math.max(0, Math.min(ys.length - 1, (x - CW / 2) / CW - st.c0)), a = Math.min(ys.length - 1, f | 0), b = Math.min(ys.length - 1, a + 1), t = f - a; return { y: ys[a] * (1 - t) + ys[b] * t, g: gs[a] * (1 - t) + gs[b] * t }; };
    st.mid = ys.reduce(function (a, b) { return a + b; }, 0) / ys.length + 2 * S;
    return st;
  }
  // Staves side by side bend alike and start and stop together: one lost part
  // of the way across (a stamp, a crease, a thumb) is carried on as its
  // neighbour goes, if there are lines there at all.
  function carry(P) {
    var L = P.staves, near = 17 * S;
    for (var pass = 0; pass < 2; pass++) L.forEach(function (s, i) {
      [L[i - 1], L[i + 1], L[i - 2], L[i + 2]].forEach(function (n) {
        if (!n || n.side !== s.side || Math.abs(n.mid - s.mid) > near * 1.6) return;
        [-1, 1].forEach(function (side) {
          var lack = side < 0 ? s.x0 - n.x0 : n.x1 - s.x1; if (lack < CW * 3) return;
          var end = side < 0 ? s.x0 + CW * 2 : s.x1 - CW * 2, a = s.at(end), b = n.at(end), ys = [], gs = [], seen = 0, m = Math.round(lack / CW);
          for (var j = 1; j <= m; j++) {
            var x = side < 0 ? s.x0 - j * CW + CW / 2 : s.x1 + j * CW - CW / 2, c = n.at(x), y = a.y + c.y - b.y, g = a.g + c.g - b.g, on = 0;
            for (var k = 0; k < 5; k++) { var v = 0; for (var q = -2; q <= 2; q++) v = Math.max(v, sample(P.d, P.w, P.h, x, y + k * g + q)); if (v > P.ink * .3) on++; }
            if (on >= 4) seen++; ys.push(y); gs.push(g);
          }
          if (seen < m * .45) return;
          if (side < 0) { s.ys = ys.reverse().concat(s.ys); s.gs = gs.reverse().concat(s.gs); s.c0 -= m; s.x0 -= m * CW; }
          else { s.ys = s.ys.concat(ys); s.gs = s.gs.concat(gs); s.x1 += m * CW; }
        });
      });
    });
  }
  // A staff by itself, its lines level: line k (0 the top one) at row
  // (UP + k) * S, and darkness as it was.
  function strip(P, st, ink) {
    var x0 = Math.max(0, st.x0 - 3 * S), x1 = Math.min(P.w - 1, st.x1 + S), W = x1 - x0, H = (UP + 4 + DOWN) * S, o = new Float32Array(W * H);
    for (var x = 0; x < W; x++) { var a = st.at(x + x0); for (var y = 0; y < H; y++) o[y * W + x] = Math.min(1, sample(P.d, P.w, P.h, x + x0, a.y + (y / S - UP) * a.g) / ink); }
    return { d: o, w: W, h: H, x0: x0, st: st, page: function (X, Y) { var a = st.at(X + x0); return [X + x0, a.y + (Y / S - UP) * a.g]; } };
  }

  function open(gray, w, h) {
    var d = darkness(gray, w, h), gap = lineGap(d, w, h);
    if (!gap) return null;
    var k = S / gap, t = thin(d, w, h, .25, Math.max(2, Math.round(gap * .42))), sl = lean(t, w, h);
    var P = level(d, w, h, k, sl);
    // How dark the print is here: a photograph's black is a dark grey.
    var hist = new Uint32Array(101), n = 0; for (var i = 0; i < P.d.length; i++) { var v = Math.min(100, Math.round(P.d[i] * 100)); if (v > 22) { hist[v]++; n++; } }
    var need = n * .12, q = 100; while (q > 30 && (need -= hist[q]) > 0) q--;
    P.ink = Math.max(.35, q / 100); P.gap = gap; P.lean = sl;
    unstamp(P);
    P.staves = staves(P, P.ink * .33);
    carry(P);
    P.strips = P.staves.map(function (s) { return strip(P, s, P.ink); });
    return P;
  }

  // ---------- lines of music, and their bar lines ----------
  // How much of a stroke from one point to another is ink, a pixel's wander
  // either side allowed.
  function stroke(P, xa, ya, xb, yb) {
    var n = Math.max(2, Math.round(Math.abs(yb - ya))), on = 0;
    for (var i = 0; i <= n; i++) { var t = i / n, x = xa + (xb - xa) * t, y = ya + (yb - ya) * t, v = 0; for (var k = -1; k <= 1; k++) v = Math.max(v, sample(P.d, P.w, P.h, x + k, y)); if (v > P.ink * .42) on++; }
    return on / (n + 1);
  }
  function through(P, a, b, x) {
    var ya = a.at(x), yb = b.at(x), best = 0, y0 = ya.y + 4 * ya.g, y1 = yb.y;
    for (var t = -3; t <= 3; t++) best = Math.max(best, stroke(P, x, y0, x + t * (y1 - y0) / (9 * S), y1));
    return best;
  }
  function across(P, a, x) { var y = a.at(x), best = 0; for (var t = -1; t <= 1; t++) best = Math.max(best, stroke(P, x - t, y.y, x + t, y.y + 4 * y.g)); return best; }
  function systems(P) {
    var L = P.staves, out = [], cur = null;
    L.forEach(function (s, i) {
      var tied = false, n = L[i - 1];
      if (n && n.side === s.side && s.mid - n.mid < 24 * S) for (var x = Math.max(n.x0, s.x0) - 1.6 * S; x <= Math.min(n.x0, s.x0) + 2.6 * S && !tied; x++) if (through(P, n, s, x) > .82) tied = true;
      if (tied) cur.staves.push(i); else { cur = { staves: [i], side: s.side }; out.push(cur); }
    });
    out.forEach(function (sy) { bars(P, sy); });
    // The stroke down the edge may be lost in a fold: staves whose bars fall
    // in the very same places are one line of music all the same.
    for (var i = 1; i < out.length; i++) {
      var a = out[i - 1], b = out[i], la = L[a.staves[a.staves.length - 1]], fb = L[b.staves[0]];
      var A = a.bars.filter(function (q) { return !q.open; }), B = b.bars.filter(function (q) { return !q.open; });
      if (la.side === fb.side && fb.mid - la.mid < 18 * S && A.length > 1 && B.length > 1 && B.filter(function (q) { return A.some(function (z) { return Math.abs(z.x - q.x) < .8 * S; }); }).length >= Math.min(A.length, B.length)) {
        a.staves = a.staves.concat(b.staves); out.splice(i, 1); i--; bars(P, a);
      }
    }
    return out;
  }
  // A bar line is a NARROW spike of ink with clear paper either side of it.
  // A stem, or a chord that happens to fill the staff's height, is wider or
  // sits in a run of ink. Measured on a photographed hymnal: every bar line
  // was a third of a space wide with under .2 of ink either side, while
  // every other column that filled the height was wider or had ink beside
  // it. `a` is that staff's own run of across() readings, from x0.
  function spikes(P, a, s, x0, up, dn) {
    var out = [], i, t;
    for (i = 0; i < a.length; i++) {
      if (!(a[i] > .9)) continue;
      for (t = -5; t <= 5; t++) if (a[i + t] !== undefined && a[i + t] > a[i]) break;
      if (t <= 5) continue;
      if (out.length && i - out[out.length - 1].i <= 5) continue;
      var g = s.at(i + x0).g, l = i, r = i;
      while (l > 0 && a[l - 1] > .5) l--;
      while (r < a.length - 1 && a[r + 1] > .5) r++;
      if (r - l + 1 > .62 * g) continue;
      var win = Math.max(3, Math.round(.85 * g)), lo = 1, hi = 1;
      for (t = 1; t <= win; t++) { if (a[l - t] !== undefined) lo = Math.min(lo, a[l - t]); if (a[r + t] !== undefined) hi = Math.min(hi, a[r + t]); }
      // BOTH sides must be clear: ink on one side alone is a notehead.
      if (Math.max(lo, hi) >= .3) continue;
      // A bar line stops at the staff; a stem carries on out of it. Only the
      // side that faces OUT of the system is asked, since a bar line through
      // a brace runs on towards the staff below. Measured on that hymnal:
      // every bar line under .15, a stem 1.00.
      var y = s.at(i + x0), past = 0;
      if (up) past = Math.max(past, stroke(P, i + x0, y.y - .95 * g, i + x0, y.y - .08 * g));
      if (dn) past = Math.max(past, stroke(P, i + x0, y.y + 4 * g + .08 * g, i + x0, y.y + 4 * g + .95 * g));
      if (past >= .45) continue;
      out.push({ i: i, x: i + x0, g: g });
    }
    return out;
  }
  function bars(P, sy) {
    var L = sy.staves.map(function (i) { return P.staves[i]; }), x0 = Math.max.apply(null, L.map(function (s) { return s.x0; })), x1 = Math.min.apply(null, L.map(function (s) { return s.x1; })), n = L.length, x, k;
    var col = [], gap = [];
    for (x = x0; x <= x1 + S / 2; x++) { var f = L.map(function (s) { return across(P, s, x); }); col.push(f); gap.push(L.slice(1).map(function (s, i) { return f[i] > .74 && f[i + 1] > .74 ? through(P, L[i], s, x) : 0; })); }
    // Where a bar line runs on between two staves, they are played together.
    var joins = L.slice(1).map(function () { return 0; }), at = [];
    for (x = 0; x < col.length; x++) {
      var full = col[x].filter(function (v) { return v > .9; }).length, g = gap[x].filter(function (v) { return v > .88; }).length;
      var need = n > 2 ? n - 1 : n, sc = 0;
      if (full >= need || g) sc = col[x].reduce(function (a, b) { return a + b; }, 0) / n + (n > 1 ? g / (n - 1) * .5 : 0);
      at.push(sc);
    }
    var peaks = [];
    for (x = 0; x < at.length; x++) if (at[x] > 0 && at[x] >= Math.max.apply(null, at.slice(Math.max(0, x - 5), x + 6))) { if (!peaks.length || x - peaks[peaks.length - 1].x > 5) peaks.push({ x: x, s: at[x] }); }
    // (The stroke down the left edge joins them all, so it says nothing.)
    var inner = peaks.filter(function (p) { return p.x > 2.5 * S; });
    var lone = inner.filter(function (p, i) { return !i || p.x - inner[i - 1].x > 1.3 * S; });
    lone.forEach(function (p) { gap[p.x].forEach(function (v, i) { if (v > .85) joins[i]++; }); });
    var most = Math.max.apply(null, joins.concat([0]));
    // (One at the end that does, where the rest do not, is a hymn's.)
    sy.pairs = joins.map(function (v) { return v > 0 && v >= most * .5 && v * 3 >= lone.length; });
    var P2 = inner.filter(function (p) { return sy.pairs.every(function (j, i) { return !j || gap[p.x][i] > .85; }); }).map(function (p) { return { x: p.x + x0, s: p.s }; });
    // The staves of a hymn seldom agree on the column: a page photographed
    // at any angle leans, and that lean measured 5 to 17px between the two
    // staves of one system, so the test above -- both staves filled at the
    // very same x -- found nothing at all on it. The spikes are matched
    // within a space and a half instead.
    var SK = L.map(function (s, k) { return spikes(P, col.map(function (f) { return f[k]; }), s, x0, k === 0, k === n - 1); });
    (SK[0] || []).forEach(function (q) {
      if (q.x - x0 <= 2.5 * S) return;
      var at = [q.x];
      var ok = SK.slice(1).every(function (o) {
        var m = null;
        o.forEach(function (z) { if (Math.abs(z.x - q.x) < 1.4 * q.g && (!m || Math.abs(z.x - q.x) < Math.abs(m.x - q.x))) m = z; });
        if (m) at.push(m.x);
        return !!m;
      });
      if (!ok) return;
      var mid = at.reduce(function (a, b) { return a + b; }, 0) / at.length;
      if (!P2.some(function (z) { return Math.abs(z.x - mid) < 1.4 * q.g; })) P2.push({ x: mid, s: 1 });
    });
    P2.sort(function (a, b) { return a.x - b.x; });
    // Two close together are one double bar.
    var B = [];
    P2.forEach(function (p) { var q = B[B.length - 1]; if (q && p.x - q.xb < 1.3 * S) { q.xb = p.x; q.dbl = true; } else B.push({ x: p.x, xb: p.x, dbl: false }); });
    sy.x0 = x0; sy.x1 = x1; sy.bars = B;
    if (!B.length || B[B.length - 1].xb < x1 - 3 * S) B.push({ x: x1, xb: x1, open: true });
  }

  // ---------- what is on a staff ----------
  // A step is half a space: 0 the bottom line, 8 the top one, up from there.
  function row(p) { return (UP + 4) * S - p * S / 2; }
  var TILT = -.42;
  function shape(rx, ry, tilt, test) {
    var o = [], c = Math.cos(tilt), s = Math.sin(tilt), R = Math.ceil(Math.max(rx, ry) + 1);
    for (var y = -R; y <= R; y++) for (var x = -R; x <= R; x++) { var u = (x * c + y * s) / rx, v = (-x * s + y * c) / ry, q = Math.sqrt(u * u + v * v); if (test(q, x, y)) o.push(x, y); }
    return o;
  }
  var FULL = shape(.62 * S, .42 * S, TILT, function (q) { return q <= .92; });
  var RIM = shape(.62 * S, .43 * S, TILT, function (q) { return q > .68 && q <= 1; });
  var HOLE = shape(.42 * S, .16 * S, TILT - .1, function (q) { return q <= 1; });
  var WRIM = shape(.86 * S, .46 * S, 0, function (q, x) { return q > .6 && q <= .98 && Math.abs(x) > .34 * S; });
  var WHOLE = shape(.3 * S, .3 * S, 0, function (q) { return q <= .8; });
  // On a line, its own or a short one, the line runs through the hole: what is
  // white is either side of it, up to the right and down to the left.
  var HOLE2 = shape(.44 * S, .4 * S, 0, function (q, x, y) { return Math.abs(y) > .14 * S && Math.abs(y) < .34 * S && Math.abs(x + y * .75) < .13 * S; });
  var WHOLE2 = shape(.3 * S, .4 * S, 0, function (q, x, y) { return Math.abs(y) > .14 * S && Math.abs(y) < .32 * S && Math.abs(x) < .15 * S; });
  function box(xa, xb, ya, yb) { var o = []; for (var y = Math.round(ya * S); y <= Math.round(yb * S); y++) for (var x = Math.round(xa * S); x <= Math.round(xb * S); x++) o.push(x, y); return o; }
  var TL = box(-.62, -.4, -.5, -.3), BR = box(.4, .62, .3, .5), LEFT = box(-1.05, -.8, -.25, .25), RIGHT = box(.8, 1.05, -.25, .25), OVER = box(-.35, .35, -.8, -.62), UNDER = box(-.35, .35, .62, .8);
  function mean(T, x, y, sh, skip) {
    var s = 0, n = 0, d = T.d, w = T.w, h = T.h;
    for (var i = 0; i < sh.length; i += 2) { var X = x + sh[i], Y = y + sh[i + 1]; if (skip && onLine(Y)) continue; n++; if (X >= 0 && Y >= 0 && X < w && Y < h) s += d[Y * w + X]; }
    return n ? s / n : 0;
  }
  function onLine(y) { var r = (y - UP * S) / S, k = Math.round(r); return k >= 0 && k <= 4 && Math.abs(r - k) < .15; }

  // Long thin upright strokes.
  function stems(T) {
    var d = T.d, w = T.w, h = T.h, out = [], x, y;
    for (x = 2; x < w - 2; x++) {
      var run = 0, thinN = 0;
      for (y = 0; y <= h; y++) {
        // (A hair line may lie half on one column, half on the next.)
        var i = y * w + x, on = y < h && d[i] > .2 && d[i - 1] + d[i] + d[i + 1] > .62;
        if (on) { run++; var a = Math.round(.36 * S), l = x - a >= 0 ? d[y * w + x - a] : 0, r = x + a < w ? d[y * w + x + a] : 0; if ((l < .4 && r < .4) || onLine(y)) thinN++; }
        else { if (run >= 1.9 * S && thinN > run * .42) out.push({ x: x, y0: y - run, y1: y - 1, thin: thinN / run }); run = 0; thinN = 0; }
      }
    }
    // Neighbouring columns are one stroke.
    out.sort(function (a, b) { return a.x - b.x || a.y0 - b.y0; });
    var L = [];
    out.forEach(function (s) {
      for (var i = L.length - 1; i >= 0 && s.x - L[i].xb < 3; i--) { var q = L[i]; if (s.x - q.xb <= 2 && Math.min(q.y1, s.y1) - Math.max(q.y0, s.y0) > .5 * Math.min(q.y1 - q.y0, s.y1 - s.y0)) { q.xb = s.x; q.n++; q.sx += s.x * (s.y1 - s.y0); q.sw += s.y1 - s.y0; q.y0 = Math.min(q.y0, s.y0); q.y1 = Math.max(q.y1, s.y1); return; } }
      L.push({ xa: s.x, xb: s.x, n: 1, sx: s.x * (s.y1 - s.y0), sw: s.y1 - s.y0, y0: s.y0, y1: s.y1 });
    });
    return L.filter(function (q) { return q.xb - q.xa < .5 * S; }).map(function (q) { return { x: q.sx / q.sw, xa: q.xa, xb: q.xb, y0: q.y0, y1: q.y1 }; });
  }

  // Note heads, black (f), hollow with a stem (h) and hollow alone (w).
  function heads(T, from, to) {
    var out = [], lo = -11, hi = 19, x, p;
    for (p = lo; p <= hi; p++) {
      var y = row(p), line = !(p & 1), prev = null, rowBest = [];
      for (x = Math.max(S, from); x < Math.min(T.w - S, to); x++) {
        var best = null, z = y * T.w + x, e1 = Math.round(.42 * S), e2 = Math.round(.18 * S) * T.w;
        // Nothing here, neither black nor ringed.
        if (T.d[z] < .3 && T.d[z - e1 + e2] < .3 && T.d[z + e1 - e2] < .3 && T.d[z + e1 + 4] < .3) continue;
        for (var dy = -2; dy <= 2; dy++) {
          var Y = y + dy, bias = -Math.abs(dy) * .015;
          var inn = mean(T, x, Y, FULL);
          if (inn > .62) {
            var out1 = Math.min(mean(T, x, Y, TL, true), mean(T, x, Y, BR, true)), lr = Math.min(mean(T, x, Y, LEFT, true), mean(T, x, Y, RIGHT, true)), s = inn - .45 * out1 - .55 * lr + bias;
            if (!best || s > best.s) best = { t: 'f', s: s, x: x, y: Y, p: p };
          }
          if (inn > .34 && inn < .86) {
            var rim = mean(T, x, Y, RIM), hole = line ? mean(T, x, Y, HOLE2) : mean(T, x, Y, HOLE), lr2 = Math.min(mean(T, x, Y, LEFT, true), mean(T, x, Y, RIGHT, true));
            var s2 = rim - .8 * hole - .4 * lr2 + bias + .12;
            if (rim > .5 && hole < .55 && (!best || s2 > best.s)) best = { t: 'h', s: s2, x: x, y: Y, p: p, hole: hole };
            var wr = mean(T, x, Y, WRIM), wh = line ? mean(T, x, Y, WHOLE2) : mean(T, x, Y, WHOLE);
            var s3 = wr - .8 * wh - .4 * lr2 + bias + .1;
            if (wr > .55 && wh < .45 && (!best || s3 > best.s)) best = { t: 'w', s: s3, x: x, y: Y, p: p, hole: wh };
          }
        }
        if (best && best.s > .42) rowBest.push(best);
      }
      out = out.concat(rowBest);
    }
    // Two hollow heads a third apart are black where they touch, and that is
    // no head of its own.
    var hol = out.filter(function (c) { return c.t !== 'f' && c.s > .5; });
    out = out.filter(function (c) { return c.t !== 'f' || c.s > .9 || !(hol.some(function (h) { return h.p === c.p + 1 && Math.abs(h.x - c.x) < .45 * S; }) && hol.some(function (h) { return h.p === c.p - 1 && Math.abs(h.x - c.x) < .45 * S; })); });
    // The best of every overlapping lot.
    out.sort(function (a, b) { return b.s - a.s; });
    var keep = [];
    out.forEach(function (c) { if (!keep.some(function (k) { var dx = Math.abs(k.x - c.x) / S, dp = Math.abs(k.p - c.p); return dp === 0 ? dx < 1 : dp === 1 ? dx < .85 : false; })) keep.push(c); });
    // A wide head is as black a little to one side: its middle is meant.
    keep.forEach(function (k) { var a = 0, n = 0; out.forEach(function (c) { if (c.p === k.p && c.t === k.t && Math.abs(c.x - k.x) < .5 * S && c.s > k.s - .04) { a += c.x; n++; } }); k.mx = a / n; });
    keep.forEach(function (k) { k.x = Math.round(k.mx); });
    return keep;
  }

  // A head beyond the staff has the lines between drawn through or under it.
  function ledgers(T, h) {
    var from = h.p >= 10 ? 10 : h.p <= -2 ? -2 : null; if (from === null) return 1;
    var dir = from > 0 ? 2 : -2, on = 0, n = 0;
    for (var q = from; from > 0 ? q <= h.p : q >= h.p; q += dir) {
      var y = row(q), v = 0;
      for (var side = -1; side <= 1; side += 2) { var best = 0; for (var dy = -2; dy <= 2; dy++) { var m = 0, k = 0; for (var x = Math.round(.68 * S); x <= Math.round(.82 * S); x++) { var X = h.x + side * x, Y = y + dy; if (X > 0 && X < T.w) { m += T.d[Y * T.w + X]; k++; } } best = Math.max(best, k ? m / k : 0); } v += best; }
      n++; if (v > .34) on++;
    }
    return on / n;
  }
  // Heads a third apart touch, and in a photograph run into one blot: where
  // each is, is told by where the blot begins and ends, not by its middle.
  function stacked(T, s, dir, L, tip) {
    var F = L.filter(function (h) { return h.t === 'f'; }); if (F.length < L.length * .6 || !F.length) return L;
    var xh = Math.round(F.reduce(function (a, h) { return a + h.x; }, 0) / F.length), e = Math.round(.22 * S), ys = F.map(function (h) { return h.y; }), a = Math.min.apply(null, ys) - 1.3 * S, b = Math.max.apply(null, ys) + 1.3 * S, out = L.filter(function (h) { return h.t !== 'f'; }), run = null, R = [];
    if (dir > 0) a = Math.max(a, tip + 1.4 * S); else b = Math.min(b, tip - 1.4 * S);
    for (var y = Math.round(a); y <= Math.round(b) + 1; y++) { var m = 0; for (var x = xh - e; x <= xh + e; x++) m += at(T, x, y); m /= 2 * e + 1; if (m > .58 && y <= b) { if (!run) run = { a: y, b: y }; run.b = y; } else if (run) { R.push(run); run = null; } }
    R.forEach(function (q) {
      var len = q.b - q.a + 1, mine = F.filter(function (h) { return h.y > q.a - .3 * S && h.y < q.b + .3 * S; }), n = Math.round(len / (1.02 * S)); if (!mine.length) return;
      if (n < 1 || Math.abs(len / n - 1.02 * S) > (n > 1 ? .17 : .3) * S) { out = out.concat(mine); return; }
      var best = null; for (var p = -12; p <= 20; p++) { var c = 0; for (var i = 0; i < n; i++) c += Math.abs(row(p + 2 * i) - (q.b - len * (i + .5) / n)); if (!best || c < best.c) best = { c: c, p: p }; }
      if (best.c / n > .3 * S) { out = out.concat(mine); return; }
      for (var k = 0; k < n; k++) { var P = best.p + 2 * k, old = mine.filter(function (h) { return h.p === P; })[0]; out.push(old || { t: 'f', p: P, x: xh, y: row(P), s: Math.max(.7, mean(T, xh, row(P), FULL) - .08) }); }
    });
    return out.length ? out : L;
  }
  // Heads and stems put together. A stem goes up from the right of its heads
  // or down from their left, and runs on well past the last of them.
  // Two voices a second apart are engraved with their heads SIDE BY SIDE,
  // and then the upper voice's stem (on its head's right) and the lower
  // voice's (on its head's left) fall in the same column and are read as one
  // long stem with both heads stranded in its middle. `side()` wants a head
  // at the stem's end, so neither voice is read at all and the moment is
  // lost: measured on a photographed hymnal, that was 8 of the 11 printed
  // moments the reader missed. Such a stem is cut in two at its heads.
  function unmerge(st, hd) {
    var out = [];
    st.forEach(function (s) {
      var span = s.y1 - s.y0;
      if (span <= 3 * S) { out.push(s); return; }
      var near = hd.filter(function (h) {
        return h.t !== 'w' && h.s > .5 && Math.abs(h.x - s.x) < 1.05 * S && h.y > s.y0 && h.y < s.y1;
      });
      // a head at either end is an ordinary stem, however long
      var end = near.some(function (h) { return Math.abs(h.y - s.y0) <= .9 * S || Math.abs(h.y - s.y1) <= .9 * S; });
      var mid = near.filter(function (h) { return h.y > s.y0 + .9 * S && h.y < s.y1 - .9 * S; });
      if (end || !mid.length) { out.push(s); return; }
      var U = mid[0], D = mid[0];
      mid.forEach(function (h) { if (h.y < U.y) U = h; if (h.y > D.y) D = h; });
      // The signature is the engraving's own: the two heads SIDE BY SIDE, a
      // second or so apart, the upper one on the left (its stem goes up from
      // its right, the lower one's down from its left, and those two columns
      // are the same). Stacked heads are one chord on one stem, not this.
      if (U === D || !(U.x < D.x) || D.x - U.x < .4 * S || D.x - U.x > 1.6 * S) { out.push(s); return; }
      if (D.y - U.y > 1.3 * S) { out.push(s); return; }
      // each half must still be long enough to be a stem at all
      if (U.y - s.y0 < 1.2 * S || s.y1 - D.y < 1.2 * S) { out.push(s); return; }
      out.push({ x: s.x, xa: s.xa, xb: s.xb, y0: s.y0, y1: U.y, sp: 1 });
      out.push({ x: s.x, xa: s.xa, xb: s.xb, y0: D.y, y1: s.y1, sp: 1 });
    });
    return out;
  }
  function chords(T, st, hd, bars) {
    var out = [], used = [];
    unmerge(st, hd).forEach(function (s) {
      if (bars.some(function (b) { return Math.abs(b - s.x) < 5; })) return;
      function side(dir) {
        var near = hd.filter(function (h) { var dx = (s.x - h.x) / S * dir; return h.t !== 'w' && dx > .3 && dx < .95 && h.y > s.y0 - .5 * S && h.y < s.y1 + .5 * S; });
        if (!near.length) return null;
        near.sort(function (a, b) { return dir > 0 ? b.y - a.y : a.y - b.y; });
        // The head at the stem's foot.
        var foot = near[0], end = dir > 0 ? s.y1 : s.y0, over = Math.abs(foot.y - end);
        // Where only ONE of the two side-by-side voices had a stem of its
        // own found, the stem it is read on is the pair's and overshoots
        // this head. The other head beside it says so.
        var pair = hd.some(function (h) {
          return h !== foot && h.t !== 'w' && h.s > .5 && Math.abs(h.y - foot.y) < 1.3 * S &&
            Math.abs(h.x - foot.x) > .4 * S && Math.abs(h.x - foot.x) < 1.6 * S;
        });
        if (over > (pair ? 2.2 : .9) * S) return null;
        near = near.filter(function (h) { return h.s > .5 && ledgers(T, h) > .6; }); if (!near.length) return null;
        // Those at the free end are its flag or its beam.
        var tip = dir > 0 ? s.y0 : s.y1, L = [near[0]];
        near.slice(1).forEach(function (h) { if (Math.abs(h.y - tip) > (h.s > .8 ? 1.6 : 2.2) * S) L.push(h); });
        if (!s.sp && Math.abs(near[0].y - tip) < 1.7 * S) return null;
        var fs = 0, hs = 0; L.forEach(function (h) { if (h.t === 'f') fs += h.s; else hs += h.s; });
        L = L.filter(function (h) { return (h.t === 'f') === (fs >= hs); });
        L = stacked(T, s, dir, L, tip);
        // One on the far side sits a second from one on the near side.
        hd.forEach(function (h) { var dx = (s.x - h.x) / S * dir; if (h.t !== 'w' && (h.t === 'f') === (fs >= hs) && h.s > .5 && dx < -.3 && dx > -.95 && ledgers(T, h) > .6 && L.some(function (q) { return Math.abs(q.p - h.p) === 1; }) && !L.some(function (q) { return q.p === h.p; })) L.push(h); });
        return { dir: dir, heads: L, s: L.reduce(function (a, h) { return a + h.s; }, 0) / L.length + .12 * L.length, tip: tip };
      }
      var up = side(1), dn = side(-1), c = !up ? dn : !dn ? up : up.s >= dn.s ? up : dn;
      if (!c) return;
      out.push({ x: s.x, stem: s, dir: c.dir, heads: c.heads, tip: c.tip, s: c.s });
    });
    // One head belongs to one stem of a kind: the better wins.
    out.sort(function (a, b) { return b.s - a.s; });
    out = out.filter(function (c) { var free = c.heads.filter(function (h) { return !used.some(function (u) { return u.h === h && u.dir === c.dir; }); }); if (!free.length) return false; if (free.length < c.heads.length * .5) return false; c.heads = free; free.forEach(function (h) { used.push({ h: h, dir: c.dir }); }); return true; });
    var taken = used.map(function (u) { return u.h; });
    // Whole notes stand alone.
    var wh = hd.filter(function (h) { return h.t === 'w' && h.s > .62 && ledgers(T, h) > .6 && !taken.some(function (t) { return Math.abs(t.x - h.x) < 1.3 * S && Math.abs(t.p - h.p) < 3; }) && !st.some(function (s) { return Math.abs(s.x - h.x) < 1.1 * S && h.y > s.y0 - S * .4 && h.y < s.y1 + S * .4; }); });
    wh.sort(function (a, b) { return a.x - b.x; });
    wh.forEach(function (h) { var q = out.filter(function (c) { return c.whole && Math.abs(c.x - h.x) < .6 * S; })[0]; if (q) q.heads.push(h); else out.push({ x: h.x, whole: true, dir: 0, heads: [h], s: h.s }); });
    out.forEach(function (c) { c.hx = c.whole ? c.x : c.x - c.dir * .55 * S; c.heads.sort(function (a, b) { return a.p - b.p; }); });
    return out.sort(function (a, b) { return a.hx - b.hx; });
  }

  // ---------- signs, by their shape ----------
  // Outlines from abcjs (MIT), in hundredths of a staff space: where the path
  // starts, then its curves. A sharp, flat or natural is about the step it is
  // on, a flag from its stem's end, everything else from the bottom line.
  var GLYPH = {
    G: [0, -583, 'c1-1 3-1 5 0c6 1 12 8 17 14c40 45 58 90 63 127c66 147 63 169 57 190c48 219 33 247 3 286c-1 291-5 295-5 295c-5 296-5 297-3 305c4 327 15 363 19 376l20 382l25 382c44 383 61 388 76 398c100 414 116 440 120 470c121 475 122 486 121 492c120 505 117 516 111 527c100 549 82 567 59 575l55 577l55 593c55 615 55 640 53 653c47 692 24 723-5 733c-12 735-17 735-26 735c-34 735-39 735-47 733c-62 729-74 722-85 711c-98 699-105 684-107 666c-108 655-106 646-101 638c-93 626-77 618-62 619c-43 620-28 636-27 657c-26 675-39 691-58 695c-63 696-69 695-74 694l-77 693l-76 694c-71 701-66 706-59 710c-41 722-19 723-3 715c16 706 30 686 36 659c38 650 39 639 39 620c40 609 40 582 39 581c39 581 37 581 35 581c26 583 22 583 11 583c-2 583-11 582-22 579c-74 566-114 523-123 470c-125 461-125 457-125 446c-125 435-125 432-123 422c-118 392-105 362-80 327l-44 281c-37 273-32 266-32 265c-32 265-33 261-34 256c-46 215-52 188-55 157c-56 139-57 117-55 106c-51 72-38 41-15 15c-10 9-2 1 0 0zm26 61c24 57 22 54 22 54c22 54 20 55 18 57c-13 79-32 111-37 148c-38 155-38 166-37 173c-36 189-31 213-23 240c-21 245-20 250-20 250c-20 251-9 236-4 229c20 194 33 163 36 132c38 124 38 109 37 101c36 85 34 76 26 61zm-12 328c-15 319-17 311-17 311c-17 311-33 330-41 341c-77 388-93 423-98 461c-98 464-98 470-98 475c-98 484-98 485-97 490c-96 497-94 502-91 509c-82 526-67 542-46 553c-34 560-20 564-5 567c5 568 21 568 33 566c39 566 39 566 38 562c35 519 29 481 17 432c16 427 15 423 15 422c15 422 10 422 5 423c-7 426-17 431-24 438c-33 447-38 459-38 472c-37 485-31 496-22 506c-17 510-12 514-7 517c-2 519-2 520-1 521c1 527-3 533-9 533c-11 532-20 528-25 525c-35 518-43 510-49 501c-72 466-62 418-27 395c-23 393-17 389-12 387c-8 386 1 383 3 383c3 383 4 383 4 383c4 382-3 358-12 328zm37 423c34 423 32 423 32 423c31 423 32 425 34 436c44 477 50 517 53 553c54 562 53 562 60 559c70 554 79 546 86 536c99 515 101 488 89 464c79 443 60 428 37 423z'],
    sharp: [0, -144, 'c3-2 7 0 9 3c9 5 9 6 9 33c9 49 9 62 10 62c10 62 13 60 17 58c26 55 27 55 30 57c33 58 33 59 33 74c33 87 33 89 32 90c31 91 31 91 30 92c29 92 25 94 19 96l10 101l9 132c9 149 9 163 10 163c10 163 13 162 17 160c26 157 27 156 30 158c33 160 33 161 33 176c33 189 33 190 32 192c31 192 31 193 30 194c29 194 25 196 19 198l10 202l9 235c9 264 9 268 9 269c6 274-1 274-3 269c-4 268-4 265-4 238l-4 208l-21 214l-37 221l-37 252c-37 286-37 285-39 287c-40 288-43 289-44 289c-45 289-48 288-49 287c-51 285-51 286-51 255c-51 240-51 227-51 227c-51 227-55 228-59 230c-68 233-69 234-71 232c-74 230-74 230-74 214c-74 201-74 200-73 199c-73 198-72 197-72 197c-71 196-66 194-61 192l-51 188l-51 156c-51 139-51 125-51 125c-51 125-55 127-59 128c-68 132-69 132-71 130c-74 128-74 128-74 112c-74 99-74 98-73 97c-73 96-72 95-72 95c-71 94-66 92-61 90l-51 86l-51 53c-51 24-50 21-50 19c-47 15-41 15-38 19c-38 21-37 24-37 51l-37 81l-21 74l-4 67l-4 36c-4 7-4 5-3 3c-3 2-2 1 0 0zm-4 137l-4 106l-21 113l-37 119l-37 151l-37 182l-36 182c-35 182-28 178-19 175l-4 169l-4 137z'],
    flat: [0, -182, 'c4-1 11 0 14 2c15 2 15 7 14 70c13 106 12 137 12 137c12 137 14 136 15 135c24 130 34 127 44 126c54 125 63 129 70 136c77 143 81 152 82 162c82 170 81 176 77 183c72 194 64 201 41 217c26 227 22 230 18 235c15 238 13 240 12 241c9 243 5 243 2 240c1 239 0 238 0 237c-1 236-2 194-3 129c-4 70-5 18-5 12l-5 2l-3 2c-3 1-1 0 0 0zm41 142c38 141 34 140 31 141c24 143 18 149 15 158c15 161 14 195 15 207c15 213 15 218 15 219l16 221l22 216c30 209 38 201 42 195c46 190 50 182 51 177c53 168 52 158 49 150c47 146 45 144 41 142z'],
    nat: [0, -147, 'c3-1 10 0 13 2c13 2 13 8 13 36c12 54 12 69 12 69c12 70 22 68 34 66c46 64 56 63 57 63c58 63 60 65 61 67l62 68l63 180c64 270 65 292 64 292c64 292 63 293 62 293c58 294 52 294 49 293c48 293 47 292 46 292c46 291 46 286 46 258c47 240 47 225 47 225c47 224 37 226 25 228c13 230 3 231 3 231c1 231-1 229-2 227l-3 225l-4 128c-5 75-5 24-5 16l-5 2l-3 1c-2 1-1 0 0 0zm48 108c48 104 48 103 48 103c46 103 12 109 12 109c12 109 11 190 11 191c11 191 47 185 47 185c47 185 48 126 48 108z'],
    r1: [0, -300, 'l1-1l72-1l142-1l144 0l144 1l144 29l144 58l144 59l142 60l72 60l1 60l0 59l-1 58l-1 29l-1 1z'],
    r2: [0, -260, 'l1-1l72-1l142-1l144 0l144 1l144 29l144 58l144 59l142 60l72 60l1 60l0 59l-1 58l-1 29l-1 1z'],
    r4: [0, -352, 'c2-1 3-1 5 0c6 0 66 72 67 75c70 80 69 85 65 91c62 95 56 101 45 111c39 116 33 121 32 122c20 135 17 154 24 169c27 174 28 175 41 190c66 219 65 218 65 221c65 223 63 225 60 226c58 226 57 225 54 222c45 213 22 206 10 208c5 209 2 212-1 217c-3 221-4 226-4 232c-5 240-3 249 0 258c2 263 3 266 5 270c8 273 8 274 6 276c4 276 3 276 0 272c-14 254-27 228-31 209c-34 196-33 187-27 183c-25 181-22 181-16 181c-5 182 11 186 26 192l31 195l10 170c-22 131-24 130-25 127c-26 124-26 121-25 118c-23 111-18 105-2 92c4 87 9 82 10 82c19 72 24 58 22 46c21 41 19 35 17 31c16 29 11 24 7 18c2 12-2 7-3 7c-4 4-3 1 0 0z'],
    r8: [0, -279, 'c9-1 16 1 22 7c25 10 27 14 29 23c30 27 31 31 32 32c33 36 36 38 39 38c41 38 42 38 44 37c49 35 61 21 65 12c67 9 69 8 70 8c72 8 74 9 75 10c75 11 71 24 51 93c38 138 26 175 26 176c26 176 24 177 23 178c21 179 20 179 17 179c14 179 13 179 11 178c10 177 8 177 8 176c7 176 10 169 30 113c42 78 52 50 52 50l45 51c31 56 23 58 12 58c4 58 2 57-5 54c-22 46-27 26-18 12c-14 6-7 1 0 0z'],
    r16: [0, -279, 'c9-1 16 1 22 7c25 10 27 14 29 23c30 27 31 31 32 32c34 37 39 39 43 38c48 35 58 22 64 11c65 9 67 8 69 8c70 8 72 9 73 10c73 11 67 34 38 141c19 213 3 272 3 273c2 273 1 274 0 274c-3 276-3 276-6 276c-9 276-10 276-12 275c-14 274-15 273-15 273c-16 273-14 266 3 209c14 175 22 147 22 146c22 146 19 147 15 148c2 153-7 154-18 154c-26 154-29 154-35 151c-52 143-58 123-48 108c-39 95-19 93-9 103c-5 107-3 111-1 121c0 127 2 131 3 132c5 134 7 135 9 135c11 135 12 135 14 134c18 132 27 122 32 113c33 111 34 108 37 99c45 72 52 50 52 50c52 50 49 50 46 51c40 53 31 56 25 57c21 58 18 58 12 58c4 58 2 57-5 54c-22 46-27 26-18 12c-14 6-7 1 0 0z'],
    u1: [-13, 48, 'l0-48l3-48l5-48l5-46c5-42 6-35 7-30c10-10 19 10 34 36l47 57c58 75 65 87 70 97c81 118 86 136 86 155c87 175 84 197 77 220c74 229 70 239 69 240c68 242 65 243 63 243c62 243 58 242 57 240c55 238 55 235 56 232c58 228 62 216 63 211c69 193 71 178 71 161c71 152 71 150 70 146c65 120 47 91 11 54l5 48l3 48l0 48l0 0z'],
    u2: [-13, 97, 'l0-97l3-97l5-97l5-92c6-78 10-63 18-48c24-36 29-27 43-8c60 16 66 26 72 38c78 50 81 62 83 72c84 79 84 92 83 97c82 105 79 113 76 119l75 122l77 128c84 144 87 157 86 172c86 192 81 211 74 231c70 240 69 241 66 242c64 243 62 243 60 242c58 241 57 240 56 238c55 236 55 234 57 228c66 210 70 191 71 173c71 165 71 159 69 152c65 137 56 121 40 102c34 96 20 81 12 74l6 68l5 82l5 97l3 97l0 97l0 0zm21 1c17-3 12-8 10-10l5-14l5-12c5-9 6-2 7 4c11 21 19 38 34 59c36 62 41 70 46 77l60 97l65 105c66 105 67 100 68 96c69 91 69 80 68 75c64 53 50 30 21 1z'],
    v1: [73, -279, 'c3-2 7-1 9 2c10 3 12 7 14 10c25 33 30 54 31 76c31 93 28 107 21 123c13 139 4 151-21 180c-38 199-45 208-52 218c-60 230-66 243-70 254c-72 261-73 271-73 277l-73 279l-76 279l-79 279l-79 231l-79 182l-76 182l-73 182l-67 178c-43 164-27 151-13 138c-3 128 4 118 9 108c15 96 17 86 15 71c14 51 7 30-3 11c-5 8-5 7-4 4c-3 2-2 1 0 0z'],
    v2: [88, -291, 'c3-2 7-1 9 2c11 4 14 13 15 22c16 26 16 39 15 43c14 48 13 53 12 58c10 62 6 70 3 75l1 78l2 81c8 94 11 110 11 123c10 139 5 153-5 168c-13 179-18 185-44 211c-64 231-73 242-80 256c-85 267-88 279-88 289l-88 291l-91 291l-94 291l-94 194l-94 97l-91 97l-88 97l-88 112l-88 126l-85 124c-70 117-62 111-52 105c-22 85-5 65 0 43c0 41 0 38 0 33c0 25 0 21-3 14c-3 11-4 9-5 8c-5 5-3 2 0 0zm-8 97c-9 94-10 92-10 92c-10 92-10 93-11 93c-12 94-23 106-36 118c-44 126-52 134-55 136c-74 157-84 173-87 192c-88 194-88 199-88 204l-88 213l-86 212c-74 205-59 195-50 189c-41 182-36 178-30 172c-6 147 1 125-8 97z'],
    F: [0, -401, 'c5 0 21 0 27 0c74 6 105 27 117 63c120 74 122 82 122 96c122 108 121 114 119 124c109 173 74 216 11 253c-11 266-39 280-69 293c-74 295-78 297-79 298c-80 298-81 298-81 298c-83 298-86 296-86 294c-86 292-85 291-79 288c-40 265-13 247 9 227c16 221 30 207 34 202c59 173 72 146 75 114c76 109 76 91 75 86c72 60 63 39 49 25c41 17 32 12 22 10c1 5-21 12-37 28c-44 36-50 47-54 57l-55 60l-52 58c-47 55-44 55-38 55c-34 55-32 55-29 56c-4 62 8 89-4 112c-10 125-22 133-36 134c-55 135-73 123-79 105c-82 98-82 88-80 76c-75 47-56 22-31 9c-22 4-10 1 0 0zm149 33c160 30 171 36 174 47c178 62 165 75 149 72c137 69 130 55 136 43c139 38 144 34 149 33zm149 129c160 127 171 133 174 144c177 155 170 166 159 168c148 171 137 165 135 154c132 143 139 132 149 129z'],
    common: [0, -301, 'c9-1 18 0 26 1c41 5 56 14 65 26c74 36 79 50 80 61c81 74 74 86 62 90c58 91 58 91 53 91c49 91 48 91 45 90c37 87 31 82 27 75c25 71 24 68 24 63c23 49 31 37 44 33c46 32 48 32 52 32l58 32c59 32 59 32 59 32c59 32 58 30 56 28c43 14 23 7 3 9c-13 11-23 18-27 31c-32 43-33 56-33 101c-33 139-32 152-30 162c-27 176-22 184-12 189c-1 194 16 195 29 190c46 184 60 170 69 152c70 147 73 141 74 137c75 134 75 132 77 132c80 131 83 134 82 136c82 141 77 154 74 161c61 184 41 199 19 202c6 203-14 201-28 196c-40 191-50 185-59 177c-73 162-82 143-85 118c-86 110-86 92-85 84c-82 59-74 39-59 25c-50 17-41 11-29 6c-21 3-10 1 0 0z'],
    cut: [0, -335, 'c1-1 1-1 6-1c11-1 11-1 12 0l13 1l13 17l13 33l16 33c33 33 48 39 61 50c75 61 84 79 86 95c86 108 79 120 67 123c64 125 63 125 59 125c55 125 53 125 51 124c42 121 36 116 33 108c31 105 30 102 29 97c29 83 37 70 50 66c52 65 53 65 58 65l63 65c64 66 65 66 65 65c65 65 59 59 56 57c45 48 33 43 18 42l13 42l13 135l13 227l18 227c27 226 34 225 42 220c56 214 67 201 74 185c76 181 78 174 79 170c80 167 81 166 83 165c86 165 88 167 88 170c87 173 85 180 83 185c70 216 45 236 17 236l13 236l13 252l13 268l12 269c11 270 11 270 6 270c1 270 1 270 0 269l-1 268l-1 251l-1 235l-3 234c-19 231-33 226-45 218c-47 216-51 213-53 210c-68 196-77 177-80 151c-81 144-81 125-80 118c-77 93-68 73-53 58c-48 53-43 50-37 46c-27 41-16 37-3 35l-1 34l-1 18l-1 1zm-1 135c-1 63-1 45-1 45c-3 45-9 48-12 50c-18 55-22 62-24 73c-27 84-27 96-27 134c-27 173-27 185-24 196c-21 210-16 218-6 223c-5 223-2 224-2 225l-1 225l-1 135z'],
    d2: [0, -393, 'c7-1 22 0 30 2c39 5 50 9 56 14c74 26 81 43 79 63c77 81 70 93 57 104c50 110 39 116 17 125c0 132-6 135-14 140c-21 144-21 144-17 143c-12 142 0 142 5 143c14 145 23 149 32 155c45 163 56 166 65 165c68 164 70 163 72 161c74 159 76 155 76 154c76 153 78 151 79 151c82 151 84 153 84 155c84 156 82 162 81 166c74 179 60 189 45 192c39 193 29 193 24 192c13 190 7 187-2 178c-8 172-10 171-15 169c-26 166-39 171-44 181c-45 183-46 188-46 190c-46 192-48 193-50 193c-52 193-53 193-54 191c-55 189-53 177-50 169c-47 161-41 153-33 145c-27 139-22 134-9 125c8 113 16 106 22 99c33 86 38 71 37 52c36 36 32 22 25 15c20 10 15 8 10 8c-1 7-10 13-11 21c-11 26-9 29-3 36c2 43 3 47 2 54c0 62-5 69-12 72c-20 76-27 76-36 72c-39 70-40 70-43 67c-45 65-46 63-47 60c-50 55-51 50-50 43c-48 33-44 24-37 17c-27 8-14 2 0 0z'],
    d4: [0, -393, 'c3-1 5-2 7 0c8 0 9 2 9 3c9 4-16 33-46 69c-75 104-100 133-101 133c-101 134-99 134-68 134l-34 134l-34 103c-34 75-34 73-33 72c-33 71-31 69-26 66c-12 57-8 52-2 38c0 34 1 31 2 31c3 29 7 30 7 33c8 34 8 40 8 84l8 134l22 134c36 134 36 134 38 135c41 137 41 142 38 144c36 144 36 144 22 144l8 144l8 149c8 156 9 163 12 168c17 178 24 183 34 185c38 185 39 186 39 189c39 190 38 191 38 192c37 192 36 192 31 192c26 192 22 192 4 189c-7 187-19 187-30 189c-48 192-52 192-57 192c-62 192-63 192-63 192c-64 191-64 190-64 189c-64 186-63 185-60 185c-50 183-43 178-38 168c-35 163-34 156-34 149l-34 144l-69 144c-106 144-106 144-109 142c-111 141-113 137-112 135c-112 135-110 132-108 130c-98 118-87 103-81 91c-76 84-70 70-67 63c-60 45-56 29-55 10c-55 2-55 1-52 0l-51-1l-45 1c-36 3-32 4-26 4c-18 5-10 3 0 0z'],
    d3: [0, -393, 'c4 0 18 0 24 1c52 5 69 18 72 38c72 43 72 55 71 60c70 70 65 79 58 82c54 84 53 86 52 87c51 90 51 92 52 95c53 97 54 98 58 100c68 105 74 115 77 127c77 133 77 145 77 149c74 160 70 167 63 175c54 184 40 190 22 192c17 193 2 193-3 192c-27 188-44 176-48 158c-48 157-48 154-48 151c-48 146-48 145-48 142c-46 139-44 136-41 133c-38 130-35 128-31 126c-29 125-28 125-24 125c-19 125-19 125-16 126c-12 128-9 130-6 133c-2 137 1 142 2 148c2 151 2 152 1 154c0 156-1 157-6 161c-13 165-14 168-14 172c-13 179-7 183 4 185c9 185 13 185 16 184c27 180 33 168 35 148c35 142 35 123 34 117c33 108 30 101 25 99c21 96 19 96-1 96c-18 96-19 96-20 96c-22 94-23 91-22 88c-20 86-20 86 0 86c19 86 21 86 24 84c27 83 30 79 31 77c34 71 35 65 35 51c36 36 34 28 31 21c27 15 22 10 16 9c12 8 2 8-2 9c-10 11-14 14-14 20c-15 24-14 26-6 31c-2 34-1 36 0 39c0 48-8 58-17 60c-31 63-45 53-45 39c-45 33-43 26-39 21c-38 18-33 13-29 10c-22 5-11 2 0 0z'],
    d5: [0, -393, 'c2-1 0-1 14 1c46 5 70 5 104 0c111-1 112-1 114 1c116 3 116 4 112 7c96 24 70 34 40 37c33 38 25 39 18 39c13 39 12 39 11 39c10 40 9 41 8 42l7 44l7 65l7 86l10 84c19 76 28 71 38 69c43 68 57 68 63 69c97 74 115 91 118 122c119 128 119 136 118 141c116 154 108 167 98 176c88 183 77 189 65 191c48 195 26 192 11 184c-3 177-11 167-13 155c-14 146-12 138-5 132c-2 129 0 127 4 126c7 125 8 125 12 125c16 125 17 125 20 126c24 127 26 129 29 132c34 137 37 142 37 148c37 151 37 151 36 153c35 156 35 156 29 160c27 162 25 164 24 165c19 170 22 177 29 181c35 184 48 185 55 184c67 182 74 169 76 147c77 141 77 122 76 117c74 101 69 90 62 84c60 82 55 79 52 79c48 78 41 79 36 80c24 82 14 87 8 95c6 98 4 99 3 99c1 99-1 98-2 97c-3 96-3 95-3 50c-3 6-3 3-2 2c-2 2-1 0 0 0z'],
    d6: [0, -393, 'c5 0 15 0 21 1c32 3 42 7 50 14c57 21 61 30 60 40c60 46 58 51 53 56c50 59 47 61 43 63c40 63 39 63 35 63c31 63 30 63 27 63c24 61 21 59 18 56c13 51 10 46 10 40c10 36 10 36 12 34c12 33 14 32 15 31c17 29 19 28 21 27c22 26 23 25 24 24c25 22 25 22 25 20c25 17 25 17 24 15c21 10 14 7 6 8c-1 8-5 10-10 14c-20 23-24 42-22 83l-22 91l-18 90c-8 86-2 86 9 86c28 88 41 93 51 103c57 110 62 117 63 127c64 131 64 133 64 139c64 146 64 148 63 152c62 162 57 170 51 176c44 183 36 187 26 190c11 194-5 194-16 190c-36 184-50 166-58 139c-63 123-65 102-64 86c-60 39-34 5 0 0zm9 96c5 94-2 94-5 95c-15 97-19 104-21 117c-22 124-22 156-21 163c-19 179-12 185 2 185c7 185 10 184 14 182c22 176 25 165 25 140c25 111 21 99 9 96z'],
    d8: [0, -393, 'c4 0 13 0 17 0c34 2 49 8 58 17c63 22 67 27 69 34c70 38 70 48 69 52c66 63 60 73 48 85l44 89l48 91c67 103 77 121 77 140c76 149 74 157 69 165c63 173 55 180 45 185c22 196-9 196-33 185c-53 175-65 157-64 138c-63 125-57 115-41 99c-34 93-34 93-35 92c-40 89-47 82-50 77c-60 63-62 46-54 31c-45 14-25 2 0 0zm20 9c14 8 5 7 2 8c-2 9-6 10-9 12c-11 14-16 19-18 21c-24 33-23 46-15 54c-12 57-10 58 10 70c22 77 33 82 33 83c34 83 41 75 46 69c48 64 52 57 53 53c54 50 54 48 54 43c54 38 53 35 52 31c47 20 35 12 20 9zm1 113l-23 99c-24 99-26 101-28 103c-44 117-50 129-49 142c-48 163-31 179-7 184c-3 185-2 185 5 185c13 185 15 184 21 181c33 176 40 163 39 150c39 142 34 134 28 129c26 128 14 121 1 113z'],
    d7: [0, -393, 'c3-1 6 0 7 2c8 3 8 4 8 7c8 10 8 11 9 12c9 14 11 15 12 15c12 15 14 14 15 13c27-3 48-5 67 7c69 9 72 11 74 13c80 18 84 21 90 21c99 21 110 17 118 10c119 9 121 6 123 4c124 2 126 0 127 0c129-1 132 0 133 3c134 5 134 6 130 12c127 15 123 22 120 27c89 73 74 108 70 143c69 147 69 152 69 159c69 171 69 173 71 184c72 190 72 190 72 192c71 193 69 194 68 194c67 194 64 194 61 192c50 189 46 189 39 189c32 189 29 189 19 192c12 194 10 195 9 194c7 193 6 192 6 190c6 188 14 171 22 156c36 128 57 96 87 53c90 50 92 47 92 47c92 47 90 48 88 48c81 52 75 53 68 53c58 54 53 51 45 44c32 32 21 29 15 34c12 36 10 41 9 45c8 48 8 50 8 71c8 92 7 93 7 94c5 97 0 97-2 94c-3 93-3 92-3 48c-3 4-3 3-2 2c-2 1-1 0 0 0z'],
    d9: [0, -393, 'c5 0 17 0 21 1c27 2 33 5 39 8c58 21 71 50 74 85c76 118 68 149 50 170c37 186 19 194 0 193c-16 192-30 187-39 178c-47 172-51 163-50 153c-50 146-48 141-43 137c-39 134-37 132-33 130c-30 129-29 129-25 129c-21 129-20 129-17 130c-14 132-11 134-8 137c-3 141 0 147 0 153c0 156 0 157-2 158c-2 159-4 161-5 162c-7 163-9 165-10 166c-12 166-13 168-14 169c-15 170-15 171-15 173c-15 175-15 176-14 178c-11 183-4 185 4 185c11 185 15 183 20 179c30 170 34 151 32 110l32 101l28 103c18 106 12 107 1 106c-18 105-31 99-41 90c-47 83-51 75-53 65c-54 62-54 60-54 53c-54 46-54 45-53 41c-51 31-47 23-41 17c-39 15-37 13-36 12c-27 5-15 2 0 0zm15 9c12 8 8 8 5 8c-5 10-12 17-14 31c-15 39-15 56-15 67c-13 89-7 98 8 98c22 99 29 92 31 76c32 69 32 37 31 30c29 17 25 10 15 9z'],
    d1: [0, -394, 'c1-1 3 0 9 2c19 7 22 7 32 2c35 1 37 0 38 0c39 0 40 2 41 3c42 5 42 7 42 80c42 130 42 155 42 158c43 162 44 166 46 170c50 180 58 185 67 186c71 187 72 187 72 190c72 192 72 192 71 193c70 194 70 194 65 194c60 194 56 194 38 191c26 189 15 189 3 191c-15 194-18 194-24 194c-29 194-29 194-30 193c-31 192-31 192-31 190c-31 187-30 187-26 186c-16 185-9 180-4 170c-3 166-2 162-1 158c0 155 0 137 0 102c0 52 0 50-1 49c-2 47-3 46-6 46c-8 46-8 46-9 46c-9 47-15 59-21 74c-27 89-33 101-33 102c-34 104-36 105-38 105c-41 105-43 103-43 100c-43 99-1 2 0 0z'],
    // (These two about their own middle.)
    segno: [-48, -145, 'c10-1 21 0 30 5c45 13 56 27 60 45c61 51 61 61 60 65c58 70 55 75 51 77c47 79 41 79 36 79c25 76 19 67 19 54c20 50 21 47 22 43c24 38 28 35 32 33c33 32 34 32 34 31c34 31 34 29 33 28c31 22 26 17 21 14c6 7-10 12-17 26c-20 33-21 40-20 50c-16 74 0 95 31 116c37 120 47 126 48 126c48 126 65 98 86 63l123 0l134 0l145 0l144 0c142 3 65 135 65 135c65 135 68 137 71 139c105 158 127 178 137 199c152 229 144 264 119 281c110 286 102 289 91 290c65 291 42 272 36 244c35 239 35 229 36 225c38 219 41 214 45 213c49 211 55 210 60 211c71 213 77 223 77 235c76 240 75 243 74 247c72 251 68 255 64 257c63 257 62 258 62 258c62 259 62 260 63 261c65 267 70 273 75 275c90 283 106 278 113 264c116 257 117 249 116 240c112 215 96 194 65 174c59 170 49 164 48 164c48 164 31 192 11 227l-26 290l-38 290l-49 290l-48 289c-46 286 31 155 31 154c31 154 28 153 25 151c-9 132-31 112-41 91c-53 67-51 39-35 20c-26 9-14 2 0 0zm113 117c113 117 115 117 117 117c121 117 124 119 126 123c127 125 127 130 126 133c125 135 123 137 121 138c119 139 118 139 116 139c113 139 113 139 111 138c107 136 105 132 105 128c105 123 108 119 113 117zm-23 151c-22 151-21 151-19 151c-15 151-12 153-10 157c-9 159-9 164-10 166c-11 169-13 170-15 171c-17 172-17 172-20 172c-22 172-23 172-25 171c-29 170-31 166-31 162c-31 157-28 153-23 151z'],
    coda: [-3, -134, 'c2-2 5-1 7 2c8 3 8 4 8 21l8 39l10 39c15 39 22 42 28 45c50 57 64 87 67 124c67 127 67 130 67 130c67 130 75 130 85 130c104 130 104 130 105 132c106 134 106 136 105 138c104 140 104 140 85 140c75 140 67 140 67 141c67 141 67 143 67 146c64 187 47 218 22 228c19 230 13 231 10 231l8 231l8 249c8 266 8 267 7 269c5 272 0 272-2 269c-2 267-2 266-2 249l-2 231l-5 231c-10 231-17 228-22 225c-44 213-59 183-62 146c-62 143-62 141-62 141c-62 140-70 140-79 140c-99 140-98 140-100 138c-101 136-101 134-100 132c-98 130-99 130-79 130c-70 130-62 130-62 130c-62 130-62 127-62 124c-58 84-42 52-17 42c-14 41-8 39-5 39l-2 39l-2 21c-2 1-2 2 0 0zm-2 89c-2 51-2 49-3 49c-4 49-10 51-12 51c-23 58-29 72-32 97c-33 104-33 117-33 125l-33 130l-18 130l-2 130l-2 89zm13 50c12 50 10 49 9 49l8 49l8 89l8 130l23 130l39 130l39 120c38 89 34 72 27 60c23 55 18 51 13 50zm-2 181l-2 140l-18 140l-33 140l-33 151c-33 163-33 170-31 178c-28 204-19 218-4 221l-2 221l-2 181zm39 151l39 140l23 140l8 140l8 181l8 221l9 221c24 218 34 204 37 178c38 170 38 163 39 151z']
  };
  var RAST = {};
  function raster(name, k) {
    var key = name + k; if (RAST[key]) return RAST[key];
    var g = GLYPH[name], u = S * k / 100, polys = [], cur = [], x = g[0], y = g[1], sx = x, sy = y; cur.push([x, y]);
    // (Every number in the path is from where it starts.)
    g[2].replace(/([a-z])([^a-z]*)/g, function (_, c, a) {
      var n = (a.match(/-?\d+/g) || []).map(Number), i;
      if (c === 'z') { cur.push([sx, sy]); polys.push(cur); cur = []; x = sx; y = sy; return ''; }
      if (c === 'm') { x = g[0] + n[0]; y = g[1] + n[1]; sx = x; sy = y; if (cur.length > 1) polys.push(cur); cur = [[x, y]]; return ''; }
      if (c === 'l') { x = g[0] + n[0]; y = g[1] + n[1]; cur.push([x, y]); return ''; }
      var ax = g[0] + n[0], ay = g[1] + n[1], bx = g[0] + n[2], by = g[1] + n[3], ex = g[0] + n[4], ey = g[1] + n[5];
      for (i = 1; i <= 5; i++) { var t = i / 5, q = 1 - t; cur.push([q * q * q * x + 3 * q * q * t * ax + 3 * q * t * t * bx + t * t * t * ex, q * q * q * y + 3 * q * q * t * ay + 3 * q * t * t * by + t * t * t * ey]); }
      x = ex; y = ey; return '';
    });
    if (cur.length > 1) polys.push(cur);
    var x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    polys.forEach(function (p) { p.forEach(function (q) { q[0] *= u; q[1] *= u; x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }); });
    var ox = Math.floor(x0) - 1, oy = Math.floor(y0) - 1, w = Math.ceil(x1) + 1 - ox + 1, h = Math.ceil(y1) + 1 - oy + 1, a = new Float32Array(w * h), SS = 4;
    for (var r = 0; r < h * SS; r++) {
      var Y = oy + (r + .5) / SS, hits = [];
      polys.forEach(function (p) { for (var i = 0; i < p.length; i++) { var A = p[i], B = p[(i + 1) % p.length]; if ((A[1] <= Y) !== (B[1] <= Y)) hits.push([A[0] + (Y - A[1]) / (B[1] - A[1]) * (B[0] - A[0]), A[1] < B[1] ? 1 : -1]); } });
      hits.sort(function (m, n) { return m[0] - n[0]; });
      for (var wd = 0, j = 0; j < hits.length - 1; j++) { wd += hits[j][1]; if (!wd) continue; var a0 = hits[j][0] - ox, a1 = hits[j + 1][0] - ox; for (var c = Math.floor(a0); c <= Math.floor(a1) && c < w; c++) a[(r / SS | 0) * w + c] += Math.max(0, Math.min(c + 1, a1) - Math.max(c, a0)) / SS; }
    }
    for (var z = 0; z < a.length; z++) a[z] = Math.min(1, a[z]);
    return RAST[key] = { w: w, h: h, ox: ox, oy: oy, a: a };
  }
  // How alike the page is to a sign put with its own start at x, y: 1 the
  // same, 0 nothing alike. The staff's lines are not held against it.
  // (Asked first on every other point each way; the rest only if that is near.)
  function likely(T, R, x, y, need) { return like(T, R, x, y, 2) < need - .14 ? 0 : like(T, R, x, y); }
  function like(T, R, x, y, st) {
    st = st || 1;
    var n = 0, sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0, d = T.d, w = T.w, X0 = Math.round(x) + R.ox, Y0 = Math.round(y) + R.oy;
    for (var j = st >> 1; j < R.h; j += st) { var Y = Y0 + j; if (Y < 0 || Y >= T.h) continue; var ln = !T.free && onLine(Y); for (var i = st >> 1; i < R.w; i += st) { var X = X0 + i; if (X < 0 || X >= w) continue; var a = R.a[j * R.w + i], b = d[Y * w + X], q = ln && a < .6 ? .08 : 1; n += q; sa += a * q; sb += b * q; saa += a * a * q; sbb += b * b * q; sab += a * b * q; } }
    if (!n) return 0; var va = saa - sa * sa / n, vb = sbb - sb * sb / n; return va > 0 && vb > n * .004 ? (sab - sa * sb / n) / Math.sqrt(va * vb) : 0;
  }
  // The best place for a sign near x..x2 on the step at row y.
  function seek(T, name, ks, x, x2, y, dy, step) {
    var best = { s: 0 };
    ks.forEach(function (k) { var R = raster(name, k); for (var X = x; X <= x2 - R.w - R.ox + 2; X += step || 1) for (var q = -dy; q <= dy; q++) { var s = likely(T, R, X, y + q, best.s); if (s > best.s) best = { s: s, x: X, y: y + q, k: k, w: R.w + R.ox, name: name }; } });
    return best;
  }

  // ---------- clef, key and time ----------
  var SHARPS = [8, 5, 9, 6, 3, 7, 4], FLATS = [4, 7, 3, 6, 2, 5, 1], KS = [.9, 1, 1.1];
  function clef(T, from, to, ks) {
    var best = { s: 0 };
    [['G', 0], ['F', 0]].forEach(function (c) { var q = seek(T, c[0], ks || KS, from, to, row(0), 1, 2); if (q.s > best.s) best = { t: c[0], s: q.s, x: q.x, x2: q.x + q.w, k: q.k }; });
    return best;
  }
  // The signs after a clef: how many sharps (+) or flats (-).
  function signs(T, cl, x, to) {
    var off = cl === 'F' ? -2 : 0, best = { n: 0, s: 0, x: x };
    [['sharp', SHARPS, 1], ['flat', FLATS, -1]].forEach(function (k) {
      var at = x, n = 0, sum = 0, last = 0;
      for (var i = 0; i < 7; i++) { var q = seek(T, k[0], KS, at, Math.min(to, at + (i ? 1.9 : 3) * S), row(k[1][i] + off), 1, 1); if (q.s < (i ? .62 : .66) || i && q.x - last > 1.5 * S) break; last = q.x; n++; sum += q.s; at = q.x + q.w * .72; }
      if (n && sum > best.s) best = { n: n * k[2], s: sum, x: at };
    });
    return best;
  }
  var KNOWN = ['4/4', '3/4', '2/4', '6/8', '12/8', '9/8', '3/8', '2/2', '3/2', '5/4', '4/2', '7/8', '6/4'];
  function timesig(T, x, to) {
    var best = null;
    ['common', 'cut'].forEach(function (c) { var q = seek(T, c, KS, x, to, row(0), 1, 2); if (q.s > .62 && (!best || q.s > best.s)) best = { t: c === 'cut' ? '2/2' : '4/4', s: q.s, x: q.x, x2: q.x + q.w }; });
    // Set in the upper half of the staff, or two spaces down in the lower.
    function digits(up) {
      var L = [], y = up ? row(0) : row(0) + 2 * S;
      for (var n = 1; n <= 9; n++) [.92, 1, 1.08].forEach(function (k) { var r = raster('d' + n, k); for (var X = x; X < to - r.w; X++) for (var q = -3; q <= 3; q++) { var s = likely(T, r, X, y + q, .48); if (s > .48) L.push({ n: n, s: s, x: X, w: r.w }); } });
      L.sort(function (a, b) { return b.s - a.s; }); var K = [];
      L.forEach(function (d) { if (!K.some(function (e) { return e.n === d.n && Math.abs(e.x - d.x) < .8 * S; })) K.push(d); });
      return K;
    }
    var up = digits(true), dn = digits(false);
    if (up.length && dn.length) KNOWN.forEach(function (t) {
      var N = t.split('/')[0], D = t.split('/')[1], d = dn.filter(function (q) { return q.n === +D; })[0]; if (!d) return;
      var A = N.split('').map(function (c) { return up.filter(function (q) { return q.n === +c && Math.abs(q.x - d.x) < 1.6 * S; })[0]; }); if (A.some(function (q) { return !q; })) return;
      if (A[1] && !(A[1].x - A[0].x > .45 * S && A[1].x - A[0].x < 1.8 * S)) return;
      // (A second digit seen beside the one makes it the likelier.)
      var s = (A.reduce(function (m, q) { return m + q.s; }, 0) / A.length + d.s) / 2 + (A[1] ? .05 : 0); if (!best || s > best.s) best = { t: t, s: s, x: Math.min(A[0].x, d.x), x2: Math.max(A[A.length - 1].x, d.x) + 1.3 * S };
    });
    return best;
  }
  // The staff without its lines, for what is thin: flags, ties, dots.
  function bare(T) {
    if (T.b) return T.b;
    var o = new Float32Array(T.d), w = T.w, most = Math.round(.34 * S);
    for (var k = 0; k < 5; k++) { var c = Math.round((UP + k) * S); for (var x = 0; x < w; x++) {
      var y = c; if (T.d[y * w + x] < .3) { if (T.d[(y - 1) * w + x] >= .3) y--; else if (T.d[(y + 1) * w + x] >= .3) y++; else continue; }
      var a = y, b = y; while (a > 0 && T.d[(a - 1) * w + x] > .3 && y - a < S) a--; while (b < T.h - 1 && T.d[(b + 1) * w + x] > .3 && b - y < S) b++;
      if (b - a + 1 <= most) for (var j = a - 1; j <= b + 1; j++) o[j * w + x] = 0;
    } }
    return T.b = { d: o, w: w, h: T.h };
  }

  // ---------- lengths, dots, signs, rests ----------
  function near(T, x, y, r) { var m = 0; for (var j = -r; j <= r; j++) for (var i = -r; i <= r; i++) { var X = Math.round(x) + i, Y = Math.round(y) + j; if (X >= 0 && Y >= 0 && X < T.w && Y < T.h) m = Math.max(m, T.d[Y * T.w + X]); } return m; }
  function at(T, x, y) { x = Math.round(x); y = Math.round(y); return x >= 0 && y >= 0 && x < T.w && y < T.h ? T.d[y * T.w + x] : 0; }
  // Is there a beam from one stem's end to the next one's, the k-th in?
  function beam(T, A, B, k, from, to) {
    var g = A.dir > 0 ? 1 : -1, best = 0;
    for (var o = -.2; o <= .21; o += .1) {
      var ya = A.tip + g * (.25 + .75 * k + o) * S, yb = B.tip + g * (.25 + .75 * k + o) * S, s = 0, n = 0;
      for (var t = from; t <= to + 1e-6; t += (to - from) / 14) { var x = A.x + (B.x - A.x) * t, y = ya + (yb - ya) * t; s += Math.min(at(T, x, y), at(T, x, y - .13 * S), at(T, x, y + .13 * S)); n++; }
      best = Math.max(best, s / n);
    }
    return best;
  }
  function flags(T0, c) {
    var T = bare(T0);
    // How often the page is dark, going along the stem just to the right of
    // it: a flag leaves its stem once, two of them twice.
    var g = c.dir, end = (g > 0 ? Math.min.apply(null, c.heads.map(function (h) { return h.y; })) - .7 * S : Math.max.apply(null, c.heads.map(function (h) { return h.y; })) + .7 * S), most = Math.min(3 * S, Math.abs(end - c.tip));
    function runs(dx) { var n = 0, run = 0, tot = 0; for (var i = -Math.round(.3 * S); i <= most; i++) { var y = c.tip + g * i, d = at(T, c.x + dx, y); if (d > .45) { run++; } else { if (run > .22 * S) { n++; tot += run; } run = 0; } } if (run > .22 * S) { n++; tot += run; } return { n: n, tot: tot }; }
    var one = Math.max(seek(T, g > 0 ? 'u1' : 'v1', KS, c.x - 1, c.x + 3 * S, c.tip, 3, 1).s, 0), two = Math.max(seek(T, g > 0 ? 'u2' : 'v2', KS, c.x - 1, c.x + 3 * S, c.tip, 3, 1).s, 0);
    var a = runs(.3 * S), b = runs(.55 * S);
    c.fl = [one, two, a.n, b.n, a.tot, b.tot];
    c.fs = Math.max(one, two);
    if (!a.n && !b.n || a.tot + b.tot < .8 * S || c.fs < .47) return 0;
    return two > one + .04 && two > .52 && Math.max(a.n, b.n) > 1 ? 2 : 1;
  }
  function lengths(T, cs, bx) {
    function barOf(x) { var n = 0; bx.forEach(function (b) { if (x > b) n++; }); return n; }
    cs.forEach(function (c) {
      var f = 0, h = 0; c.heads.forEach(function (q) { if (q.t === 'f') f += q.s; else h += q.s; }); c.hollow = !c.whole && h > f; c.left = 0; c.right = 0; c.bar = barOf(c.hx);
    });
    var st = cs.filter(function (c) { return !c.whole; });
    [1, -1].forEach(function (dir) {
      var L = st.filter(function (c) { return c.dir === dir; }).sort(function (a, b) { return a.x - b.x; });
      for (var i = 0; i < L.length - 1; i++) {
        var A = L[i], B = L[i + 1]; if (A.bar !== B.bar || A.hollow || B.hollow || B.x - A.x > 13 * S) continue;
        if (beam(T, A, B, 0, .12, .88) < .62) continue;
        A.right = 1; B.left = 1;
        for (var k = 1; k < 3; k++) {
          var full = beam(T, A, B, k, .15, .85) > .6;
          if (full) { A.right = k + 1; B.left = k + 1; continue; }
          // A stub belongs to one of the two: half a beam from its stem.
          var w = .75 * S / (B.x - A.x);
          if (A.right === k && beam(T, A, B, k, .25 * w, w) > .66) A.stub = Math.max(A.stub || 0, k + 1);
          if (B.left === k && beam(T, A, B, k, 1 - w, 1 - .25 * w) > .66) B.stub = Math.max(B.stub || 0, k + 1);
          break;
        }
      }
    });
    cs.forEach(function (c) {
      c.lv = Math.max(c.left, c.right, c.stub || 0); c.beamed = c.lv > 0;
      if (!c.whole && !c.hollow && !c.lv) c.lv = flags(T, c);
      c.dur = c.whole ? 16 : c.hollow ? 8 : 4 / Math.pow(2, c.lv);
      var on = 0, x0 = c.heads.reduce(function (m, h) { return Math.max(m, h.x); }, 0);
      c.heads.forEach(function (h) { var s = 0; (h.p & 1 ? [h.p] : [h.p + 1, h.p - 1]).forEach(function (p) { s = Math.max(s, dot(T, x0, row(p))); }); if (s > .5) on++; h.dot = s; });
      c.dots = on >= c.heads.length * .5 ? 1 : 0;
    });
  }
  // A dot: a small black spot with white all round it, to the right.
  function spot(T, X, Y) {
    var inn = 0, n = 0, out = 0, m = 0;
    for (var j = -2; j <= 2; j++) for (var i = -2; i <= 2; i++) if (i * i + j * j <= 5) { inn += at(T, X + i, Y + j); n++; }
    for (var a = 0; a < 16; a++) { var u = X + Math.cos(a * Math.PI / 8) * .44 * S, v = Y + Math.sin(a * Math.PI / 8) * .44 * S; out += at(T, u, v); m++; }
    return inn / n - 1.1 * out / Math.max(1, m);
  }
  function dot(T0, x, y) {
    var T = bare(T0), best = 0;
    for (var dx = Math.round(.85 * S); dx <= 1.9 * S; dx++) {
      // (Not a repeat's.)
      if (T0.rep && T0.rep.some(function (r) { return Math.abs(r - x - dx) < .4 * S; })) continue;
      for (var dy = -3; dy <= 3; dy++) best = Math.max(best, spot(T, x + dx, y + dy));
    }
    return best;
  }

  // ---------- repeats ----------
  // Two dots about the middle line, close by a bar line, on every staff, and
  // the line a thick one: played again. Before it, from the last such sign the
  // other way about; after it, from here.
  function repeats(P, sy, bars) {
    bars.forEach(function (b) {
      if (b.open) return;
      var thick = 0, L = [0, 0], X = [[], []];
      sy.staves.forEach(function (i) {
        var T = P.strips[i], B = bare(T), a = Math.round(b.x - T.x0), z = Math.round(b.xb - T.x0), n = 0;
        for (var x = a - S; x <= z + S; x++) { var m = 0, k = 0; [1, 3, 5, 7].forEach(function (p) { for (var j = -3; j <= 3; j++) { m += at(T, x, row(p) + j); k++; } }); if (m / k > .55) n++; }
        thick += n / sy.staves.length;
        [-1, 1].forEach(function (sd, o) {
          var best = 0, bx = 0; for (var d = Math.round(.35 * S); d <= 1.7 * S; d++) { var x = sd < 0 ? a - d : z + d, u = 0, v = 0; for (var dy = -2; dy <= 2; dy++) { u = Math.max(u, spot(B, x, row(3) + dy)); v = Math.max(v, spot(B, x, row(5) + dy)); } if (Math.min(u, v) > best) { best = Math.min(u, v); bx = x; } }
          L[o] += best / sy.staves.length; X[o].push(bx);
        });
      });
      ['shut', 'from'].forEach(function (w, o) { if (o && b.xb > sy.x1 - 2 * S) return; if (L[o] > (thick > .4 * S ? .42 : .72)) { b[w] = L[o]; sy.staves.forEach(function (i, k) { (P.strips[i].rep = P.strips[i].rep || []).push(X[o][k]); }); } });
      b.thick = thick / S;
    });
  }
  // The brackets over the bars that are another ending each time: a level line
  // with its left end turned down. { x, x2, y, cont: goes on from the line
  // before, on: runs to the end of this one }.
  function endings(P, SY, over) {
    var st = SY.staves[0].T.st, up = 13, x; if (over) for (x = SY.x0; x < SY.x1; x += 4 * S) { var a = st.at(x), b = over.at(x); up = Math.min(up, (a.y - b.y - 5.2 * b.g) / a.g); }
    if (up < 3) return []; var R = room(P, SY, 0, up); if (!R) return [];
    var out = [];
    threads(R).forEach(function (t) {
      if (t.e > .7 || Math.abs(t.m) > .02 || t.x1 - t.x0 < 3 * S) return;
      function hook(x) { var best = 0; for (var d = -4; d <= 4; d++) { var y = t.at(x), on = 0, n = 0, ov = 0; for (var j = Math.round(.2 * S); j <= .8 * S; j++) { n++; if (at(R, x + d, y + j) > .36) on++; } for (j = Math.round(.35 * S); j <= .8 * S; j++) if (at(R, x + d, y - j) > .4) ov++; best = Math.max(best, on / n - ov / n); } return best > .75; }
      // Two of them end to end are one line with a hook on the way.
      var cut = [t.x0]; SY.bars.forEach(function (b) { var x = b.xb - R.x0; if (x < t.x0 + 2 * S || x > t.x1 - 1.5 * S) return; for (var d = -1.2 * S; d <= 1.2 * S; d += 4) if (hook(x + d)) { cut.push(x + d); return; } });
      cut.forEach(function (x0, i) {
        var h = i > 0 || hook(x0), x1 = cut[i + 1] || t.x1, near = SY.bars.some(function (b) { return Math.abs(b.xb - R.x0 - x0) < 1.6 * S; });
        if (!(h && (near || x0 < 12 * S)) && !(x0 < 12 * S && x1 - x0 > 3 * S)) return;
        out.push({ x: R.x0 + x0, x2: R.x0 + x1, y: (t.at(x0) - R.h) / S, cont: !h, on: x1 > R.w - 1.6 * S && !hook(x1) });
      });
    });
    return out.sort(function (a, b) { return a.x - b.x; });
  }
  // ---------- grace notes ----------
  // A small black head with a short stem up from its right, just before a note
  // of the usual size: white all round but for the stem, its flag and the
  // stroke through them. (A flat has its upright on the left, a natural and a
  // sharp on both sides, a rest none.)
  var SMALL = shape(.41 * S, .28 * S, TILT, function (q) { return q <= .9; }), BIG = shape(.62 * S, .44 * S, TILT, function (q) { return q > .8 && q <= 1.04; });
  var SL = box(-.84, -.62, -.12, .22), SR = box(.62, .84, -.1, .3), SO = box(-.5, -.08, -.8, -.56), SU = box(-.32, .36, .5, .72);
  function smallHead(T, x, y) {
    var inn = mean(T, x, y, SMALL); if (inn < .6) return 0;
    var out = [SL, SR, SO, SU].map(function (b) { return mean(T, x, y, b, true); }), s = inn - .35 * Math.max(out[0], out[1]) - .3 * out[2] - .3 * out[3] - .5 * Math.max(0, mean(T, x, y, BIG, true) - .45);
    return s;
  }
  // The stem of one: how much of it is there, and how far up it goes.
  function smallStem(T, x, y) {
    var best = { on: 0 };
    for (var dx = Math.round(.24 * S); dx <= .56 * S; dx++) {
      var on = 0, n = 0, clear = 0, m = 0;
      for (var k = Math.round(.3 * S); k <= 1.65 * S; k++) { n++; if (Math.max(at(T, x + dx, y - k), at(T, x + dx + 1, y - k), at(T, x + dx - 1, y - k)) > .36) on++; if (k > .6 * S && !onLine(y - k)) { m++; if (at(T, x + dx - .34 * S, y - k) > .45) clear++; } }
      var v = on / n - .5 * clear / Math.max(1, m); if (v > best.on) best = { on: v, dx: dx };
    }
    if (best.on < .6) return null;
    var top = 0; for (var j = Math.round(1.6 * S); j <= 4 * S; j++) { if (Math.max(at(T, x + best.dx, y - j), at(T, x + best.dx + 1, y - j), at(T, x + best.dx - 1, y - j)) > .36) top = j; else break; }
    best.len = top / S; return best;
  }
  // The sign before a grace note is as small as it is and always as far off,
  // so it is looked for there and nowhere else, and on the staff without its
  // lines: between two of them a small flat looks like a sharp.
  var BY = { flat: -1.2, sharp: -.9, nat: -1.22 };
  function smallSign(T0, g) {
    var B = bare(T0), T = { d: B.d, w: B.w, h: B.h, free: true }, L = [];
    ['flat', 'sharp', 'nat'].forEach(function (n) {
      var b = { t: n, s: 0 }; [.56, .62, .68].forEach(function (k) { var R = raster(n, k); for (var dx = -.28; dx <= .281; dx += .0625) for (var dy = -2; dy <= 2; dy++) { var x = Math.round(g.x + (BY[n] + dx) * S), s = like(T, R, x, row(g.p) + dy); if (s > b.s) { b.s = s; b.x = x; } } }); L.push(b);
    });
    // Then by its upright strokes: a flat has one, up on the left; a natural
    // one down on the right as well; a sharp both, each both ways.
    function up(xa, xb, ya, yb) { var m = 0; for (var x = Math.round(g.x + xa * S); x <= g.x + xb * S; x++) { var v = 0, n = 0; for (var y = Math.round(ya * S); y <= yb * S; y++) { if (onLine(row(g.p) + y)) continue; n++; v += at(T0, x, row(g.p) + y); } if (n) m = Math.max(m, v / n); } return m; }
    var ul = up(-1.36, -1.06, -.95, -.45), ur = up(-1, -.74, -.86, -.44), dr = up(-1, -.74, .52, .86);
    if (ur < .42 && (dr < .3 || dr < .6 * ul)) return L[0].s > .4 && ul > .13 ? L[0] : null;
    var o = L[1].s + (ur > .3 ? .05 : -.05) > L[2].s ? L[1] : L[2]; return o.s > .45 ? o : null;
  }
  // Is it a piece of something else that is known by its shape: a rest's
  // foot, a sharp, a flat or a natural of the usual size?
  function otherly(T, g) {
    var a = g.x - .84 * S, b = g.x + .84 * S, i;
    for (i = -1; i <= 1; i++) if (seek(T, 'r4', [.92, 1.05], Math.round(a), Math.round(b), row(Math.round((g.p - 2) / 2) * 2 + 2 * i), 1, 2).s > .6) return true;
    return ['sharp', 'nat', 'flat'].some(function (n) { for (var q = -3; q <= 3; q++) if (seek(T, n, [.9, 1.05], Math.round(a), Math.round(b), row(g.p + q), 1, 2).s > (n === 'flat' ? .74 : .66)) return true; return false; });
  }
  function graces(T, cs, bx, from) {
    var out = [];
    cs.forEach(function (c) {
      if (c.whole ? c.s < .7 : sure(c) < .72) return;
      var left = Math.min.apply(null, c.heads.map(function (h) { return h.x; })), lo = Math.max(from || 0, left - 5 * S);
      cs.forEach(function (q) { if (q !== c && !(q.whole ? q.s < .7 : sure(q) < .72) && q.hx < left - .9 * S) lo = Math.max(lo, Math.max.apply(null, q.heads.map(function (h) { return h.x; })) + .9 * S); });
      bx.forEach(function (b) { if (b < left) lo = Math.max(lo, b + .5 * S); });
      var L = [], a = c.heads[0].p - 7, b = c.heads[c.heads.length - 1].p + 7;
      for (var p = a; p <= b; p++) for (var x = Math.round(lo); x <= left - .95 * S; x++) for (var dy = -1; dy <= 1; dy++) {
        var y = row(p) + dy; if (T.d[y * T.w + x] < .5) continue;
        var s = smallHead(T, x, y); if (s < .42) continue;
        var st = smallStem(T, x, y); if (!st || st.len < 1.7 || st.len > 2.8) continue;
        L.push({ p: p, x: x, y: y, s: s + .2 * st.on - .02 * Math.abs(dy), len: st.len, sx: x + st.dx });
      }
      L.sort(function (m, n) { return n.s - m.s; });
      var K = []; L.forEach(function (g) { if (g.s > .815 && K.length < 4 && !K.some(function (k) { return Math.abs(k.x - g.x) < .8 * S; })) K.push(g); });
      K = K.filter(function (g) { return g.s > .95 || !otherly(T, g); });
      // each beside the next: the last of them just before the note itself
      K.sort(function (m, n) { return n.x - m.x; });
      var at0 = left, keep = []; K.forEach(function (g) { if (at0 - g.x < (keep.length ? 2 : 3.6) * S) { keep.push(g); at0 = g.x; } });
      if (!keep.length) return;
      // a sign of its own, as small as it is
      keep.forEach(function (g) {
        var a = smallSign(T, g); if (a) { g.acc = a.t; g.accS = a.s; } g.x0 = a ? a.x - .3 * S : g.x - .5 * S;
      });
      c.gr = keep.reverse(); out = out.concat(keep);
    });
    return out;
  }
  // How sure a note is: heads as black (or as ringed) as heads are, on a stem
  // as long as stems are. A sharp or a natural has upright strokes too, and
  // blots on them, but shorter ones.
  function sure(c) {
    if (c.whole) return c.s;
    var m = c.heads.reduce(function (a, h) { return a + h.s; }, 0) / c.heads.length, l = (c.stem.y1 - c.stem.y0) / S;
    return m + Math.min(.12, .06 * (c.heads.length - 1)) - (l < 2.65 ? .2 : 0);
  }
  function accidentals(T, cs, bx) {
    var all = [];
    cs.forEach(function (c) { c.q = sure(c); });
    cs.forEach(function (c) {
      var left = Math.min.apply(null, c.heads.map(function (h) { return h.x; })), lim = left - 3.8 * S;
      cs.forEach(function (q) { if (q !== c && q.q > .8 && q.hx < left - .9 * S) lim = Math.max(lim, Math.max.apply(null, q.heads.map(function (h) { return h.x; })) + .6 * S); });
      bx.forEach(function (b) { if (b < left) lim = Math.max(lim, b + 3); });
      if (c.gr) lim = Math.max(lim, c.gr[c.gr.length - 1].x + .5 * S);
      if (left - lim > S) c.heads.forEach(function (h) {
        ['sharp', 'flat', 'nat'].forEach(function (n) {
          for (var to = left - .5 * S, z = 0; z < 2; z++) { var q = seek(T, n, [.9, 1.05], lim, to, row(h.p), 2, 2); if (q.s < .5) break; q = seek(T, n, [q.k], q.x - 2, q.x + q.w + 2, row(h.p), 2, 1); all.push({ p: h.p, t: n, s: q.s, x: q.x, w: q.w, h: h, c: c }); to = q.x + 2; if (to - lim < S) break; }
        });
      });
    });
    all.sort(function (a, b) { return b.s - a.s; });
    var K = [], dead = [];
    all.forEach(function (a) {
      if (a.s < (a.t === 'flat' ? .72 : .68) || a.h.acc || dead.indexOf(a.c) >= 0) return;
      if (K.some(function (b) { return Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > .35 * S && Math.abs(a.p - b.p) < 5; })) return;
      // What stands in the same place is one or the other.
      var hit = cs.filter(function (q) { return q !== a.c && dead.indexOf(q) < 0 && q.heads.some(function (h) { return h.x > a.x - .5 * S && h.x < a.x + a.w + .5 * S && Math.abs(h.p - a.p) < 4; }); });
      if (hit.some(function (q) { return q.q > a.s + .08 || q.heads.length > 1 && q.q > .8; })) return;
      hit.forEach(function (q) { dead.push(q); });
      K.push(a); a.h.acc = a.t; a.h.accS = a.s;
    });
    cs.forEach(function (c) {
      if (c.whole || c.heads.length > 1 || c.q > .86 || dead.indexOf(c) >= 0) return;
      var h = c.heads[0], N = cs.filter(function (q) { var l = Math.min.apply(null, q.heads.map(function (z) { return z.x; })); return q !== c && dead.indexOf(q) < 0 && q.q > c.q && l - h.x > .7 * S && l - h.x < 1.75 * S && h.p > q.heads[0].p - 3 && h.p < q.heads[q.heads.length - 1].p + 3; })[0];
      if (!N) return;
      var best = null; N.heads.forEach(function (z) { if (z.acc || Math.abs(z.p - h.p) > 3) return; ['sharp', 'flat', 'nat'].forEach(function (n) { var q = seek(T, n, [.9, 1.05], h.x - 1.3 * S, h.x + 1.4 * S, row(z.p), 2, 1); if (q.s > .5 && (!best || q.s > best.s)) best = { s: q.s, x: q.x, w: q.w, t: n, z: z }; }); });
      if (!best && c.q > .75) return;
      dead.push(c); if (best) { best.z.acc = best.t; best.z.accS = best.s; K.push({ p: best.z.p, t: best.t, s: best.s, x: best.x, w: best.w, h: best.z, c: N }); }
    });
    // Two stems in one place are two voices only if one's notes are all over the other's.
    cs.forEach(function (c) { cs.forEach(function (q) { if (c === q || c.whole || q.whole || dead.indexOf(c) >= 0 || dead.indexOf(q) >= 0 || Math.abs(c.hx - q.hx) > .8 * S || c.dir === q.dir) return; var u = c.dir > 0 ? c : q, d = c.dir > 0 ? q : c; if (u.heads[0].p < d.heads[d.heads.length - 1].p) dead.push(c.q < q.q ? c : q); }); });
    cs = cs.filter(function (c) { return dead.indexOf(c) < 0; });
    cs.forEach(function (c) { var left = Math.min.apply(null, c.heads.map(function (h) { return h.x; })); c.signs = K.filter(function (a) { return a.c === c; }); c.x0 = c.signs.reduce(function (m, a) { return Math.min(m, a.x); }, left - .6 * S); });
    return cs;
  }
  // A whole or half rest is a black block, square at both ends.
  function slab(T, x, y) {
    var inn = 0, n = 0, i, j; for (j = -2; j <= 2; j++) for (i = -Math.round(.5 * S); i <= .5 * S; i++) { inn += at(T, x + i, y + j); n++; }
    var l = 0, r = 0, m = 0; for (j = -2; j <= 2; j++) { l += at(T, x - 1.05 * S, y + j); r += at(T, x + 1.05 * S, y + j); m++; }
    var up = 0, dn = 0, k = 0; for (i = -Math.round(.4 * S); i <= .4 * S; i++) { up += at(T, x + i, y - .55 * S); dn += at(T, x + i, y + .55 * S); k++; }
    return inn / n > .78 && l / m < .35 && r / m < .35 && up / k < .45 && dn / k < .45;
  }
  function restly(r, c) { return r.t !== 'r1' && r.t !== 'r2' && (c.q < .8 && r.s > .64 || !c.whole && r.t === 'r4' && r.s > .66 && c.heads.length < 3 && c.q < .93 && c.stem.y1 - c.stem.y0 < 3.7 * S); }
  var RESTS = { r4: 4, r8: 2, r16: 1, r2: 8, r1: 16 };
  function rests(T, cs, bx, from) {
    var L = [];
    ['r4', 'r8', 'r16', 'r2', 'r1'].forEach(function (n) {
      [0, -2, 2, -4, 4].forEach(function (sh) {
        [.92, 1.05].forEach(function (k) {
          var R = raster(n, k);
          for (var x = from; x < T.w - R.w; x += 2) {
            // Something must be there.
            var cy = row(4 + sh) , cx = x + R.w / 2; if (near(T, cx, cy + (n === 'r1' ? -.75 : n === 'r2' ? -.25 : 0) * S, 3) < .5) continue;
            if (like(T, R, x, row(sh), 2) < .42) continue;
            for (var q = -1; q <= 1; q++) { var s = like(T, R, x, row(sh) + q) - Math.abs(sh) * .012; if (s > (n === 'r1' || n === 'r2' ? .74 : n === 'r4' ? .6 : .65) && (n !== 'r1' && n !== 'r2' || slab(T, x + R.w / 2, row(sh) + (n === 'r1' ? -2.75 : -2.25) * S))) L.push({ rest: true, t: n, s: s, x: x, w: R.w, hx: x + R.w / 2, sh: sh, dur: RESTS[n] }); }
          }
        });
      });
    });
    L.sort(function (a, b) { return b.s - a.s; });
    var K = [];
    L.forEach(function (r) {
      if (K.some(function (q) { return Math.abs(q.hx - r.hx) < 1.1 * S && Math.abs(q.sh - r.sh) < 5; })) return;
      // Not a piece of a note, of its sign or of a bar line.
      if (cs.some(function (c) { return !(restly(r, c)) && r.x + r.w > c.x0 + 2 && r.x < Math.max.apply(null, c.heads.map(function (h) { return h.x; })) + .5 * S && c.heads.some(function (h) { return Math.abs(h.p - 4 - r.sh) < 7; }); })) return;
      if (cs.some(function (c) { return !c.whole && !restly(r, c) && Math.abs(c.x - r.hx) < .5 * S && c.stem.y0 < row(4 + r.sh) && c.stem.y1 > row(4 + r.sh); })) return;
      if (bx.some(function (b) { return Math.abs(b - r.hx) < .9 * S; })) return;
      K.push(r);
    });
    K.forEach(function (r) { r.dots = dot(T, r.x + r.w - .75 * S, row(5 + r.sh)) > .5 ? 1 : 0; });
    return K;
  }

  // ---------- growing louder, dying away ----------
  // The room over the top staff (0), between two (1...) or under the last, as
  // a picture of its own: level, whatever the staves do either side of it.
  function room(P, SY, g, up) {
    var st = SY.staves.map(function (s) { return s.T.st; }), a = st[g - 1], b = st[g], x0 = Math.round(SY.x0), W = Math.round(SY.x1 - SY.x0) + 1, X, H = 0, n = 0;
    function top(x) { var q; if (a) { q = a.at(x); return q.y + 4.2 * q.g; } q = b.at(x); return q.y - (up || 8) * q.g; }
    function end(x) { var q; if (b) { q = b.at(x); return q.y - .2 * q.g; } q = a.at(x); return q.y + 12 * q.g; }
    for (X = 0; X < W; X += 16) { H += end(x0 + X) - top(x0 + X); n++; } H = Math.round(H / n); if (H < 2 * S) return null;
    var d = new Float32Array(W * H);
    for (X = 0; X < W; X++) { var t = top(x0 + X), k = (end(x0 + X) - t) / H; for (var y = 0; y < H; y++) d[y * W + X] = Math.min(1, sample(P.d, P.w, P.h, x0 + X, t + y * k) / P.ink); }
    return { d: d, w: W, h: H, x0: x0 };
  }
  // Thin strokes going across, straight and nearly level, followed from left
  // to right over what crosses them: { x0, x1, at(x) }.
  function threads(R) {
    var on = [], done = [], most = .44 * S, w = R.w, h = R.h;
    for (var x = 0; x < w; x++) {
      var run = 0, L = [];
      for (var y = 0; y <= h; y++) { var v = y < h ? R.d[y * w + x] : 0; if (v > .36) run++; else { if (run && run <= most) { var a = 0, b = 0; for (var j = y - run - 1; j <= y; j++) { var q = j >= 0 && j < h ? R.d[j * w + x] : 0; a += q * j; b += q; } L.push(a / b); } run = 0; } }
      on.forEach(function (t) { t.want = t.n < 6 ? t.y : t.y + t.m * (x - t.x); t.got = -1; });
      L.forEach(function (c) { var best = null; on.forEach(function (t) { var d = Math.abs(c - t.want); if (t.got < 0 && d < 1.5 + .04 * (x - t.x) && (!best || d < best.d)) best = { d: d, t: t }; }); if (best) best.t.got = c; else on.push({ x0: x, x: x, y: c, m: 0, n: 1, P: [x, c], got: c, want: c }); });
      on = on.filter(function (t) {
        if (t.got >= 0) { if (t.x < x) { t.P.push(x, t.got); t.n++; t.x = x; t.y = t.got; if (t.n > 5) { var k = Math.min(t.n - 1, 24), i = t.P.length - 2, m = (t.P[i + 1] - t.P[i + 1 - 2 * k]) / (t.P[i] - t.P[i - 2 * k]); t.m = Math.max(-.3, Math.min(.3, m)); } } return true; }
        if (x - t.x < .9 * S) return true; done.push(t); return false;
      });
    }
    return done.concat(on).filter(function (t) { return t.x - t.x0 > 1.3 * S && t.n > .72 * (t.x - t.x0); }).map(function (t) {
      var n = 0, sx = 0, sy = 0, sxx = 0, sxy = 0, i; for (i = 0; i < t.P.length; i += 2) { n++; sx += t.P[i]; sy += t.P[i + 1]; sxx += t.P[i] * t.P[i]; sxy += t.P[i] * t.P[i + 1]; }
      var m = (n * sxy - sx * sy) / (n * sxx - sx * sx), c = (sy - m * sx) / n, e = 0; for (i = 0; i < t.P.length; i += 2) { var d = t.P[i + 1] - m * t.P[i] - c; e += d * d; }
      return { x0: t.x0, x1: t.x, m: m, c: c, e: Math.sqrt(e / n), at: function (x) { return m * x + c; } };
    }).filter(function (t) { return Math.abs(t.m) < .24; });
  }
  // Two of them that meet at one end and stand open at the other.
  function hairs(P, SY) {
    var out = [];
    for (var g = 0; g <= SY.staves.length; g++) {
      var R = room(P, SY, g); if (!R) continue; var L = threads(R).filter(function (t) { return t.e < .8; }), K = [];
      L.forEach(function (a) { L.forEach(function (b) {
        if (a === b) return; var x0 = Math.max(a.x0, b.x0), x1 = Math.min(a.x1, b.x1), lap = x1 - x0; if (lap < .34 * Math.max(a.x1 - a.x0, b.x1 - b.x0) || lap < 1.2 * S) return;
        var gl = b.at(x0) - a.at(x0), gr = b.at(x1) - a.at(x1); if (gl < 0 || gr < 0) return;
        var up = gr > gl, wide = Math.max(gl, gr) / S, thin = Math.min(gl, gr) / S; if (wide < .45 || wide > 2.4 || thin > .6 * wide) return;
        // Both lean, one each way; the open ends are one over the other.
        var ma = up ? -a.m : a.m, mb = up ? b.m : -b.m; if (ma < -.004 || mb < -.004 || Math.max(ma, mb) > 6 * Math.min(ma, mb) + .02) return;
        if (Math.abs(up ? a.x1 - b.x1 : a.x0 - b.x0) > 1.3 * S) return;
        var meet = x0 - gl / ((gr - gl) / lap), open = up ? Math.max(a.x1, b.x1) : Math.min(a.x0, b.x0), len = Math.abs(meet - open) / S;
        // (Nothing is there past where they were lost sight of: they did not
        // meet, the line of music ended.)
        var cut = up ? meet < -.5 * S : meet > R.w + .5 * S; if (cut) { meet = up ? Math.min(x0, S) : Math.max(x1, R.w - S); len = Math.abs(meet - open) / S; }
        if (len < 2.1 || len < 2.1 * wide || len > 70) return;
        K.push({ g: g, w: up ? '<' : '>', x: R.x0 + Math.min(meet, open), x2: R.x0 + Math.max(meet, open), cut: cut, s: lap / S - 6 * (a.e + b.e) / S, y: (a.at(x0) + b.at(x0)) / 2, wide: wide });
      }); });
      K.sort(function (a, b) { return b.s - a.s; });
      K.forEach(function (k) { if (!out.some(function (o) { return o.g === g && Math.min(o.x2, k.x2) - Math.max(o.x, k.x) > .3 * Math.min(o.x2 - o.x, k.x2 - k.x) && Math.abs(o.y - k.y) < 2.5 * S; })) out.push(k); });
    }
    return out.sort(function (a, b) { return a.x - b.x; });
  }

  // ---------- one line of music ----------
  function readSystem(P, sy, first) {
    // Where the page is known to have letters (a PDF's words, "mf"), what
    // looks a little like a head is a letter.
    var letter = function (T, h) { if (!P.said || h.s > (h.t === 'w' ? .86 : h.t === 'h' ? .7 : .78)) return false; var q = T.page(h.x, h.y); return P.said.some(function (b) { return q[0] > b[0] && q[0] < b[2] && q[1] > b[1] && q[1] < b[3]; }); };
    var Q = sy.staves.map(function (i) { var T = P.strips[i]; return { st: stems(T), hd: heads(T, 0, T.w).filter(function (h) { return !letter(T, h); }) }; });
    // The stems of one chord, in line on every staff and as tall as the staff,
    // look like a bar line; but a bar line has no head at its foot.
    var stemmy = sy.bars.map(function (b, z) {
      if (b.dbl || z === sy.bars.length - 1) return [0, 0];
      var no = [0, 0]; Q.forEach(function (q, k) { var T = P.strips[sy.staves[k]], x = (b.x + b.xb) / 2 - T.x0, best = 0; q.st.forEach(function (t) { if (Math.abs(t.x - x) < .3 * S && (Math.abs(t.y0 - row(8)) > .3 * S || Math.abs(t.y1 - row(0)) > .3 * S)) q.hd.forEach(function (h) { var d = Math.abs(h.x - x) / S; if (d > .3 && d < .95 && (Math.abs(h.y - t.y0) < .9 * S || Math.abs(h.y - t.y1) < .9 * S)) best = Math.max(best, h.s + (h.t === 'h' ? .3 : 0)); }); }); if (best > .9) no[0]++; if (best > .76) no[1]++; });
      return no;
    });
    var bars = sy.bars.filter(function (b, z) {
      if (stemmy[z][0] > Q.length * .5) return false;
      // No bar is so narrow that one could stand so close by the last: of the
      // two, the one with heads on it is a stem.
      return ![z - 1, z + 1].some(function (i) { var p = sy.bars[i]; return p && (i < z ? b.x - p.xb : p.x - b.xb) < 3 * S && (stemmy[z][1] > stemmy[i][1] && stemmy[z][1] >= Q.length * .5); });
    });
    repeats(P, sy, bars);
    var SY = { staves: [], x0: sy.x0, x1: sy.x1, bars: bars, side: sy.side };
    sy.staves.forEach(function (i, k) {
      var T = P.strips[i], x0 = sy.x0 - T.x0, bx = bars.map(function (b) { return b.x - T.x0; });
      var cl = clef(T, x0, x0 + 5.5 * S), ks = signs(T, cl.t, cl.x2 || x0 + 3 * S, bx[0]), st = Q[k].st, hd = Q[k].hd;
      // After a double bar the key may be another.
      var turns = []; bars.forEach(function (b, z) { if (z === bars.length - 1) return; var x = b.xb - T.x0 + 3, q = signs(T, cl.t, x, Math.min(x + 9 * S, bx[z + 1])); if (q.n && q.s / Math.abs(q.n) > .62 && (b.dbl || Math.abs(q.n) > 1)) turns.push({ bar: z + 1, n: q.n, x: x, x2: q.x }); });
      // The clef's matched width can overshoot onto what follows -- measured
      // on a hymnal, the bass staves' clefs ended 12 to 20 dots past the
      // printed signature, so the search began just after it and every one
      // was missed. A signature cannot lie inside the clef, so looking a
      // space further back costs nothing and finds them.
      var tx = Math.round((ks.n ? ks.x : cl.x2 || x0) - 1.2 * S), tm = timesig(T, tx, Math.round(tx + 7 * S)); if (tm && tm.s <= .62) tm = null;
      SY.staves.push({ time: tm, turns: turns, i: i, T: T, x0: x0, bx: bx, clef: cl, signs: ks, stems: st, hd: hd, paired: !!(sy.pairs[k] || sy.pairs[k - 1]) });
    });
    return SY;
  }
  function read1(P, SY) {
    SY.staves.forEach(function (s) {
      var T = s.T, from = (s.signs.n ? s.signs.x : s.clef.x2 || s.x0) + .3 * S;
      if (s.time && SY.staves.filter(function (q) { return q.time && q.time.t === s.time.t; }).length > SY.staves.length * .5) from = Math.max(from, s.time.x2);
      var cs = chords(T, s.stems, s.hd.filter(function (h) { return h.x > from && !s.turns.some(function (q) { return SY.staves.filter(function (z) { return z.turns.some(function (w) { return w.bar === q.bar && w.n === q.n; }); }).length >= SY.staves.length * .5 && h.x > q.x - 4 && h.x < q.x2 + 4; }); }), s.bx.concat([s.x0]));
      var gr = graces(T, cs, s.bx, from), small = function (x, p) { return gr.some(function (g) { return Math.abs(g.x - x) < .7 * S && Math.abs(g.p - p) < 3; }); };
      if (gr.length) cs = cs.filter(function (c) { return !c.heads.every(function (h) { return small(h.x, h.p); }); });
      cs = accidentals(T, cs, s.bx);
      s.rs = rests(T, cs, s.bx, Math.round(from)).filter(function (r) { return !gr.some(function (g) { return r.x + r.w > g.x0 && r.x < g.x + .6 * S && Math.abs(4 + r.sh - g.p) < 6; }); });
      cs = cs.filter(function (c) { return c.q > (c.heads.length > 1 || c.hollow ? .6 : .67) && !s.rs.some(function (r) { return Math.abs(r.hx - c.hx) < S && restly(r, c); }); });
      s.clefs = [{ x: -1, t: s.clef.t }].concat(clefs(T, cs, from));
      // A small clef is no note and no rest.
      s.clefs.slice(1).forEach(function (q) { var off = function (e) { return e.hx < q.x - .3 * S || e.hx > q.x2 + .3 * S; }; cs = cs.filter(off); s.rs = s.rs.filter(off); });
      lengths(T, cs, s.bx); s.cs = cs;
      s.rs.forEach(function (r) { r.bar = 0; s.bx.forEach(function (b) { if (r.hx > b) r.bar++; }); });
    });
    // A first bar with nothing in it is no bar: the strokes of a key or a time
    // signature, one over the other on every staff.
    if (SY.bars.length > 2 && SY.staves.every(function (s) { return !s.cs.some(function (c) { return c.bar === 0; }) && !s.rs.some(function (r) { return r.bar === 0; }); })) {
      if (SY.bars[0].from) SY.from = SY.bars[0].from; SY.bars = SY.bars.slice(1);
      SY.staves.forEach(function (s) { s.bx = s.bx.slice(1); s.turns = s.turns.filter(function (q) { return q.bar > 1; }); s.turns.forEach(function (q) { q.bar--; }); s.cs.concat(s.rs).forEach(function (e) { e.bar--; }); });
    }
  }
  // A clef may change along the way, smaller than the one the line began with.
  function clefs(T, cs, from) {
    var L = [];
    ['G', 'F'].forEach(function (n) { [.72, .82].forEach(function (k) {
      var R = raster(n, k), y = n === 'G' ? row(2) + 3 * S * 0 : 0;
      for (var x = Math.round(from); x < T.w - R.w; x += 2) for (var q = -1; q <= 1; q++) {
        // (Shrunk about the line it names: the second for G, the fourth for F.)
        var a = (n === 'G' ? S : 3 * S), s = likely(T, R, x, row(0) - a + a * k + q, .62); if (s > .62) L.push({ x: x, x2: x + R.w, t: n, s: s });
      }
    }); });
    L.sort(function (a, b) { return b.s - a.s; });
    var K = []; L.forEach(function (c) { if (!K.some(function (k) { return Math.abs(k.x - c.x) < 2 * S; }) && !cs.some(function (q) { return q.q > .85 && q.hx > c.x && q.hx < c.x2; })) K.push(c); });
    return K.sort(function (a, b) { return a.x - b.x; });
  }

  // ---------- when each note begins ----------
  // Time in 24ths of a quarter: a sixteenth is 6, a triplet's eighth 8.
  var Q = 24;
  // How long a note or rest may be, and what it costs to think so.
  function alts(e, BL) {
    var L = [], b = e.dur * 6;
    function put(d, c) { if (d > 0 && d <= BL) L.push([d, c]); }
    if (e.rest) {
      if (e.t === 'r1') { put(BL, .05); put(96, .3); put(b * .5, .9); return L; }
      put(e.dots ? b * 1.5 : b, 0); put(e.dots ? b : b * 1.5, .7); put(b * 2, 1.4); put(b / 2, 1.3); return L;
    }
    var ds = 0; e.heads.forEach(function (h) { ds += Math.max(0, Math.min(1, h.dot || 0)); }); ds /= e.heads.length;
    var no = e.dots ? .45 + (ds - .5) * 1.5 : 0, yes = e.dots ? 0 : .45 + Math.max(0, .5 - ds) * 1.5, lv = e.beamed ? 1.1 : e.fs == null ? .75 : Math.min(1.3, .35 + Math.abs(e.fs - .47) * 3);
    put(b, no); put(b * 1.5, yes);
    if (e.whole) { put(b / 2, 1.6); return L; }
    if (e.hollow) { put(b * 2, 1.8 + no); put(b / 2, 1.5 + no); put(b * .75, 1.5 + yes); return L; }
    put(b / 2, lv + no); put(b * .75, lv + yes); if (b < 24 || !e.beamed) { put(b * 2, lv + no + (b >= 24 ? .8 : 0)); put(b * 3, lv + yes + (b >= 24 ? .8 : 0)); }
    return L;
  }
  function lay(ev, BL, prior, o) {
    var n = ev.length, INF = 1e9, C = [], F = [], i, t;
    for (i = 0; i <= n; i++) { C.push(new Float64Array(BL + 1).fill(INF)); F.push([]); }
    C[0][0] = 0;
    function to(i, t, c, f) { if (t <= BL && c < C[i][t] - 1e-9) { C[i][t] = c; F[i][t] = f; } }
    var GAP = [6, 12, 18, 24, 36, 48, 72, 96, 8, 16];
    for (i = 0; i < n; i++) {
      var e = ev[i], A = e.alts || (e.alts = {}), al = A[BL] || (A[BL] = alts(e, BL));
      // Silence nobody wrote (or a rest not seen) before it.
      for (t = BL; t >= 0; t--) if (C[i][t] < INF && !(F[i][t] && F[i][t].gap)) GAP.forEach(function (g) { to(i, t + g, C[i][t] + (t === 0 ? o.lead : o.gap) + g * .004, { i: i, t: t, gap: g }); });
      for (t = 0; t <= BL; t++) {
        var c = C[i][t]; if (c >= INF) continue;
        var pr = prior ? prior(e.hx, t) : 0;
        al.forEach(function (a) { to(i + 1, t + a[0], c + a[1] + pr, { i: i, t: t, d: a[0] }); });
        to(i + 1, t, c + (e.rest ? .75 : Math.max(.5, (e.q - .45) * 4)), { i: i, t: t, drop: true });
        // Three in the time of two.
        if (i + 2 < n) {
          var g3 = [e, ev[i + 1], ev[i + 2]], b = e.dur; if (g3.every(function (x) { return x.dur === b && b <= 4 && (!!x.dots === !!e.dots); })) {
            var d = Math.round(b * 6 * (e.dots ? 1.5 : 1) * 2 / 3), p3 = pr + (prior ? prior(ev[i + 1].hx, t + d) + prior(ev[i + 2].hx, t + 2 * d) : 0);
            to(i + 3, t + 3 * d, c + (e.three ? .1 : 1.5) + p3, { i: i, t: t, tri: d });
          }
        }
      }
    }
    var best = INF, bt = 0; for (t = 0; t <= BL; t++) { var v = C[n][t] + (t < BL ? o.end + (BL - t) * .004 : 0); if (v < best) { best = v; bt = t; } }
    if (best >= INF) return null;
    var on = [], len = [], j = n; t = bt;
    while (j > 0 || (F[j] && F[j][t])) { var f = F[j][t]; if (!f) break; if (f.gap) { t = f.t; continue; } if (f.tri) { for (var z = 0; z < 3; z++) { on[f.i + z] = f.t + z * f.tri; len[f.i + z] = f.tri; } } else { on[f.i] = f.drop ? null : f.t; len[f.i] = f.d || 0; } j = f.i; t = f.t; }
    return { c: best, on: on, len: len, end: bt };
  }
  var ONE = { lead: 1.3, gap: 1.6, end: 1.5 }, TWO = { lead: .25, gap: .5, end: .45 };
  // One staff's bar, in one voice or two.
  function staffBar(ev, BL, prior) {
    if (!ev.length) return { c: .6, v: [] };
    // Two on one stem's place going the same way are one chord.
    var L = []; ev.forEach(function (e) { var p = L[L.length - 1]; if (p && !e.rest && !p.rest && e.hx - p.hx < .75 * S && (e.dir === p.dir) && e.dur === p.dur) { p.heads = p.heads.concat(e.heads); return; } L.push(e); });
    var clash = false; for (var i = 1; i < L.length; i++) if (L[i].hx - L[i - 1].hx < 1.25 * S && !L[i].rest && !L[i - 1].rest) clash = true;
    var out = null, a = clash ? null : lay(L, BL, prior, ONE); if (a) out = { c: a.c, v: [{ ev: L, r: a }] };
    var up = L.filter(function (e) { return e.dir > 0; }), dn = L.filter(function (e) { return e.dir < 0; }), free = L.filter(function (e) { return !e.dir; });
    if ((!out || out.c > .5) && (up.length && dn.length || free.length)) {
      var ways = Math.min(16, 1 << free.length);
      for (var w = 0; w < ways; w++) {
        var U = up.slice(), D = dn.slice(); free.forEach(function (e, k) { var hi = (w >> Math.min(3, k)) & 1; if (e.rest && Math.abs(e.sh) > 1) hi = e.sh > 0; (hi ? U : D).push(e); });
        if (!U.length || !D.length) continue;
        var by = function (x, y) { return x.hx - y.hx; }; U.sort(by); D.sort(by);
        var bad = [U, D].some(function (V) { return V.some(function (e, k) { return k && e.hx - V[k - 1].hx < 1 * S; }); }); if (bad) continue;
        var ru = lay(U, BL, prior, TWO), rd = lay(D, BL, prior, TWO); if (!ru || !rd) continue;
        // The two agree where they stand one over the other.
        var c = ru.c + rd.c + .3; U.forEach(function (e, k) { D.forEach(function (f, m) { if (Math.abs(e.hx - f.hx) < 1.1 * S && ru.on[k] !== rd.on[m]) c += .8; }); });
        if (!out || c < out.c - (a ? .15 : 0)) out = { c: c, v: [{ ev: U, r: ru }, { ev: D, r: rd }] };
      }
    }
    if (!out) { var z = lay(L.filter(function (e, k) { return !k || e.hx - L[k - 1].hx >= 1.25 * S; }), BL, prior, ONE); if (z) out = { c: z.c + 1, v: [{ ev: L.filter(function (e, k) { return !k || e.hx - L[k - 1].hx >= 1.25 * S; }), r: z }] }; }
    return out || { c: 9, v: [] };
  }
  function columns(res, dx) { var o = []; res.v.forEach(function (v) { v.ev.forEach(function (e, i) { if (v.r.on[i] != null) o.push({ x: e.hx + dx, t: v.r.on[i], c: res.c }); }); }); return o; }
  // A bar across all its staves: the surest first, the rest made to agree.
  function solveBar(SY, b, BL) {
    var st = SY.staves.map(function (s) { return { s: s, ev: s.cs.filter(function (c) { return c.bar === b; }).concat(s.rs.filter(function (r) { return r.bar === b; })).sort(function (x, y) { return x.hx - y.hx; }), dx: s.T.x0 }; });
    st.forEach(function (q) { q.r = staffBar(q.ev, BL, null); });
    var order = st.filter(function (q) { return q.ev.length; }).sort(function (a, c) { return a.r.c / Math.sqrt(a.ev.length) - c.r.c / Math.sqrt(c.ev.length); }), cols = [];
    order.forEach(function (q, k) {
      if (k) {
        var known = cols.slice().sort(function (a, c) { return a.x - c.x; });
        q.r = staffBar(q.ev, BL, function (x, t) {
          x += q.dx; var c = 0, lo = -1, hi = 1e9;
          for (var i = 0; i < known.length; i++) { var z = known[i], w = z.c < .6 ? 1 : .5; if (Math.abs(z.x - x) < .7 * S) { if (z.t !== t) c = Math.max(c, w * (.7 + Math.min(.6, Math.abs(z.t - t) / 40))); else return 0; } else if (z.x < x - 1.1 * S && z.t >= t) c = Math.max(c, w * .7); else if (z.x > x + 1.1 * S && z.t <= t) c = Math.max(c, w * .7); }
          return c;
        });
      }
      if (q.r.c < 3) cols = cols.concat(columns(q.r, q.dx));
    });
    return st;
  }

  // ---------- the whole of it ----------
  function page(gray, w, h, words) {
    var P = open(gray, w, h); if (!P || !P.staves.length) return null;
    if (words && words.length) P.said = tokens(P, words).map(function (t) { return [t.x - .1 * S, t.y - .8 * t.h, t.x2 + .1 * S, t.y + .3 * t.h]; });
    var last = null, out = { P: P, systems: systems(P).map(function (sy) { var SY = readSystem(P, sy); read1(P, SY); SY.hairs = hairs(P, SY); SY.ends = endings(P, SY, last); last = SY.staves[SY.staves.length - 1].T.st; return SY; }) };
    return out;
  }
  var METERS = { 96: '4/4', 72: '3/4', 144: '12/8', 48: '2/4', 108: '9/8', 36: '3/8', 120: '5/4', 192: '4/2', 84: '7/8' };
  function cost(SY, b, BL) { var c = 0, n = 0; SY.staves.forEach(function (s) { var ev = s.cs.filter(function (q) { return q.bar === b; }).concat(s.rs.filter(function (r) { return r.bar === b; })).sort(function (x, y) { return x.hx - y.hx; }); if (!ev.length) return; c += Math.min(4, staffBar(ev, BL, null).c); n++; }); return n ? c / n : 0; }
  function meters(sys) {
    // What is printed after the key, and what the bars themselves add up to,
    // line by line; it seldom changes, so a change has to be worth it. A
    // change is ALWAYS printed, so one with nothing printed must outweigh
    // the whole line's own fit, which grows with its bars -- a flat 3 let a
    // hymnal's 4/4 slide to 3/4 from its third line on, every line of it.
    var all = Object.keys(METERS).map(Number), prev = null, back = [];
    sys.forEach(function (SY) {
      var votes = {}; SY.staves.forEach(function (s) { var t = s.time; if (t) votes[t.t] = (votes[t.t] || 0) + t.s; });
      var k = Object.keys(votes).sort(function (a, b) { return votes[b] - votes[a]; })[0];
      SY.seen = k && votes[k] > SY.staves.length * .53 ? k : null; SY.sure = k ? votes[k] / SY.staves.length : 0;
      var say = SY.seen && SY.seen.split('/'), sl = say ? Math.round(say[0] * 96 / say[1]) : 0;
      SY.costs = all.map(function (BL) { var c = 0; SY.bars.forEach(function (_, b) { c += cost(SY, b, BL); }); return c - (BL === sl ? (1 + .4 * SY.bars.length) * 1.5 : 0) + (BL === 192 || BL === 36 || BL === 120 || BL === 84 ? .6 : 0); });
      var row = all.map(function (_, i) { var best = { c: prev ? 1e9 : 0, from: -1 }; if (prev) all.forEach(function (_, j) { var c = prev[j].c + (i === j ? 0 : SY.seen ? 1 : 3 + 1.2 * SY.bars.length); if (c < best.c) best = { c: c, from: j }; }); return { c: best.c + SY.costs[i], from: best.from }; });
      back.push(row); prev = row;
    });
    if (!prev) return;
    var at = 0; prev.forEach(function (q, i) { if (q.c < prev[at].c) at = i; });
    for (var i = sys.length - 1; i >= 0; i--) {
      var BL = all[at], SY = sys[i], say = SY.seen && SY.seen.split('/');
      SY.run = { BL: BL, meter: say && Math.round(say[0] * 96 / say[1]) === BL ? SY.seen : METERS[BL], seen: SY.seen, c: SY.costs[at] / Math.max(1, SY.bars.length) }; at = back[i][at].from;
    }
    // 6/8 and 3/4 are as long as each other: what is printed goes for the lines after it.
    var last = null; sys.forEach(function (SY) { if (last && last.BL === SY.run.BL && !SY.run.seen) SY.run.meter = last.meter; last = SY.run; });
  }
  var LET = [0, 2, 4, 5, 7, 9, 11];
  function pitch(p, cl, alt) { var s = p + (cl === 'F' ? 18 : 30); return LET[((s % 7) + 7) % 7] + 12 * (Math.floor(s / 7) + 1) + alt; }
  var ORDER = [3, 0, 4, 1, 5, 2, 6];
  function keyAlt(n, step) { var l = ((step % 7) + 7) % 7, k = ORDER.indexOf(l); return n > 0 && k < n ? 1 : n < 0 && 6 - k < -n ? -1 : 0; }
  function arc(T0, xa, ya, xb, yb) {
    var T = bare(T0), best = 0, x0 = xa + .7 * S, x1 = xb - .7 * S; if (x1 - x0 < .5 * S) { x0 = xa + .5 * S; x1 = xb - .5 * S; }
    [-1, 1].forEach(function (sd) { [.1, .35, .6, .85].forEach(function (o) { [.15, .3, .45, .65, .9, 1.2, 1.6].forEach(function (g) {
      if (g > .12 * (x1 - x0) / S + .45) return;
      var n = 14, on = 0, off = 0; for (var i = 1; i < n; i++) { var t = i / n, x = x0 + (x1 - x0) * t, y = ya + (yb - ya) * t + sd * (o + 4 * g * t * (1 - t)) * S; if (Math.max(at(T, x, y), at(T, x, y - 1), at(T, x, y + 1)) > .38) on++; if (at(T, x, y + sd * .42 * S) > .4) off++; }
      var s = (on - .6 * off) / (n - 1); if (s > best) best = s;
    }); }); });
    return best;
  }
  // A bar shorter than the rest: before the first one, before a double bar or
  // at the end of a line, the other part of it after. Every staff runs out
  // at the same place, and nothing has to be bent to make it so. (first: the
  // piece begins with it, and a quaver may be all there is of it.)
  function shorter(SY, b, BL, st, first) {
    function mean1(L) { var c = 0, n = 0; L.forEach(function (q) { if (q.ev.length) { c += q.r.c; n++; } }); return n ? c / n : 9; }
    var full = mean1(st), best = null; if (full < .8) return null;
    for (var t = first ? 12 : 24; t < BL; t += 12) { var L = solveBar(SY, b, t), c = mean1(L) + (t % 24 ? .1 : 0); if (!best || c < best.c - .01) best = { c: c, len: t, st: L }; }
    return best && best.c < full - .7 && best.c < .7 ? best : null;
  }
  // A photograph may hold more than one song: the facing page of a hymnal is
  // another hymn, and its lines are no part of this one. Where a title is
  // printed over a line, a song begins there; the one kept is the one whose
  // title is the song's, else the first, and the rest are read no further
  // (2026-12-29). Only what somebody read off the pictures says where a title
  // is; a PDF's own words do not, so a PDF is left whole.
  function titleOf(pg, si) {
    var R = pg.read && pg.read[si]; if (!R) return '';
    var out = [];
    R.forEach(function (r) { if (r && r.kind === 'title') (r.pieces || []).forEach(function (q) { if (q && q.w) out.push(String(q.w).trim()); }); });
    var w = plain(out.join(' ')).replace(/\s+/g, ' ').trim();
    return letters(w).length > 2 ? w : '';
  }
  function songs(pages, want) {
    var L = [], runs = [], cur = null;
    (pages || []).forEach(function (pg) { if (!pg) return; pg.systems.forEach(function (SY, si) { SY.other = false; L.push({ SY: SY, t: titleOf(pg, si) }); }); });
    if (!L.length) return 0;
    L.forEach(function (q) {
      if (!cur || q.t && letters(q.t) !== letters(cur.t)) runs.push(cur = { t: q.t || (cur ? cur.t : ''), L: [] });
      cur.L.push(q.SY);
    });
    if (runs.length < 2) return 0;
    var w = letters(want), keep = w && runs.filter(function (r) { var t = letters(r.t); return t && (t === w || t.indexOf(w) >= 0 || w.indexOf(t) >= 0); })[0];
    keep = keep || runs[0];
    var n = 0; runs.forEach(function (r) { if (r !== keep) r.L.forEach(function (SY) { SY.other = true; n++; }); });
    return n;
  }
  function score(pages) {
    var sys = [], line = 0; pages.forEach(function (p, i) { if (p) p.systems.forEach(function (SY) { SY.page = i; SY.line = line++; if (!SY.other) sys.push(SY); }); });
    // Every staff of a line shows the same key; the reading most agree on.
    sys.forEach(function (SY) { var v = {}; SY.staves.forEach(function (s) { v[s.signs.n] = (v[s.signs.n] || 0) + 1 + s.signs.s * .01; }); SY.key = +Object.keys(v).sort(function (a, b) { return v[b] - v[a]; })[0] || 0; });
    sys.forEach(function (SY) { SY.keys = {}; var v = {}; SY.staves.forEach(function (s) { s.turns.forEach(function (q) { var k = q.bar + ':' + q.n; v[k] = (v[k] || 0) + 1; }); }); Object.keys(v).forEach(function (k) { if (v[k] >= SY.staves.length * .5 && +k.split(':')[1] !== SY.key) SY.keys[k.split(':')[0]] = +k.split(':')[1]; }); });
    meters(sys);
    var out = [], now = 0;
    sys.forEach(function (SY) {
      SY.bars.forEach(function (bar, b) {
        var st = solveBar(SY, b, SY.run.BL); if (bar.open && b && (bar.x - SY.bars[b - 1].xb) < .4 * (SY.bars[b - 1].x - (b > 1 ? SY.bars[b - 2].xb : SY.x0)) || bar.open && !st.some(function (q) { return q.ev.length; })) return;
        if (!b) now = SY.key; if (SY.keys[b] != null) now = SY.keys[b];
        var B = { SY: SY, b: b, BL: SY.run.BL, meter: SY.run.meter, key: now, staves: st, len: SY.run.BL, off: 0 }, sh = shorter(SY, b, B.BL, st, !out.length);
        if (sh) { B.len = sh.len; B.staves = sh.st; }
        out.push(B);
      });
    });
    // Names: the key, then what has been said on that line in that bar.
    out.forEach(function (B) {
      B.staves.forEach(function (q) {
        var L = []; q.r.v.forEach(function (v, vi) { v.ev.forEach(function (e, i) { if (!e.rest && v.r.on[i] != null) L.push({ e: e, t: v.r.on[i], d: v.r.len[i], v: vi }); }); });
        L.sort(function (a, c) { return a.t - c.t || a.e.hx - c.e.hx; });
        var said = {}, cl; B.notes = B.notes || [];
        L.forEach(function (n) {
          cl = 'G'; q.s.clefs.forEach(function (c) { if (c.x < n.e.hx) cl = c.t; });
          n.e.heads.forEach(function (h) { var step = h.p + (cl === 'F' ? 18 : 30); if (h.acc) said[step] = h.acc === 'sharp' ? 1 : h.acc === 'flat' ? -1 : 0; var a = said[step] != null ? said[step] : keyAlt(B.key, step); B.notes.push({ q: q, st: B.SY.staves.indexOf(q.s), e: n.e, h: h, step: step, alt: a, m: pitch(h.p, cl, a), t: n.t, d: n.d, v: n.v, B: B }); });
          // Its grace notes go to the head they lead to: the nearest one.
          if (n.e.gr && !n.e.gr.done) {
            n.e.gr.done = true; var mine = B.notes.filter(function (z) { return z.e === n.e; }), end = n.e.gr[n.e.gr.length - 1], to = mine.sort(function (y, z) { return Math.abs(y.h.p - end.p) - Math.abs(z.h.p - end.p); })[0];
            if (to) to.g = n.e.gr.map(function (g) { var st = g.p + (cl === 'F' ? 18 : 30); return pitch(g.p, cl, g.acc ? g.acc === 'sharp' ? 1 : g.acc === 'flat' ? -1 : 0 : said[st] != null && !(st === to.step && to.h.acc) ? said[st] : keyAlt(B.key, st)); });
          }
        });
      });
    });
    // Tied on: the same line again just as it ends, with a bow between.
    out.forEach(function (B, i) {
      B.notes.forEach(function (n) {
        var end = n.t + n.d, N = end >= B.len ? out[i + 1] : B; if (!N || !N.notes) return; var t = N === B ? end : 0;
        var m = N.notes.filter(function (q) { return q !== n && q.st === n.st && q.step === n.step && q.t === t; })[0]; if (!m || m.e === n.e) return;
        if (m.h.acc && m.m !== n.m) return;
        var T = n.q.s.T, s;
        if (N.SY === B.SY) s = arc(T, n.h.x, n.h.y, m.h.x, m.h.y);
        else { var xe = n.q.s.bx[B.b]; s = Math.max(arc(T, n.h.x, n.h.y, xe + 1.5 * S, n.h.y), arc(T, n.h.x, n.h.y, 2 * xe - n.h.x, n.h.y) * .9); }
        n.arc = s; n.next = m;
      });
      // A chord struck again is tied note for note, or not at all: they are
      // judged together, and one alone has to be the plainer.
      var by = [];
      B.notes.forEach(function (n) { if (!n.next) return; var g = by.filter(function (q) { return q.a === n.e && q.b === n.next.e; })[0]; if (!g) by.push(g = { a: n.e, b: n.next.e, L: [] }); g.L.push(n); });
      by.forEach(function (g) {
        var m = g.L.reduce(function (a, n) { return a + n.arc; }, 0) / g.L.length, cross = g.L[0].t + g.L[0].d >= B.len, all = g.L.length > 1 && m > .62;
        g.L.forEach(function (n) { if (all ? n.arc > .3 : n.arc > (cross ? .85 : g.L.length > 1 ? .8 : .72)) { n.tie = n.next; n.next.held = n; if (!n.next.h.acc) n.next.m = n.m; } });
      });
    });
    // Growing and dying away: from when to when. One that runs to the end of a
    // line goes on where the next begins.
    var DD = { bars: out };
    sys.forEach(function (SY, i) {
      var at = placer(DD, SY); (SY.hairs || []).forEach(function (h) { if (h.on) return; var a = at.when(h.x, true), b = at.till(h.x2); if (a) { h.B = a.B; h.t = a.t; } if (b) { h.E = b.B; h.e = b.t; } });
      var N = sys[i + 1]; if (!N) return;
      SY.hairs.forEach(function (h) {
        if (h.x2 < SY.x1 - 3 * S || !N.hairs) return; var up = h.w === '<', q = N.hairs.filter(function (z) { return z.g === h.g && z.w === h.w && !z.on && z.x < N.x0 + 12 * S; })[0]; if (!q || (up ? h.wide > q.wide : h.wide < q.wide)) return;
        var b = placer(DD, N).till(q.x2); if (b) { h.E = b.B; h.e = b.t; q.on = h; }
      });
    });
    // Their numbers, and where in its bar a short one stands.
    var no = 0;
    out.forEach(function (B, i) {
      var p = out[i - 1];
      if (B.len < B.BL && !i) { B.off = B.BL - B.len; B.no = no; }
      else if (p && p.len < p.BL && i > 1 && !p.off && p.len + B.len === B.BL) { B.off = p.len; B.no = no; }
      else B.no = ++no;
      B.notes.forEach(function (n) { n.at = n.t + B.off; });
    });
    return { bars: out, sys: sys };
  }

  // A bilingual hymnal prints each line of words again underneath in another
  // writing, and the song is sung in one of them. Rows that are mostly CJK are
  // left out of what somebody else read off a picture, before those rows are
  // laid onto the ink (2026-12-29). A PDF's own words need no such test: a row
  // of them is already dropped unless it has two letters together.
  var CJK = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uac00-\ud7af\uff01-\uff60]/;
  function chinese(L) {
    var n = 0, m = 0;
    (L || []).forEach(function (t) { String(t && t.s != null ? t.s : t).split('').forEach(function (c) { if (/\s/.test(c)) return; m++; if (CJK.test(c)) n++; }); });
    return m > 0 && n > m * .4;
  }

  // ---------- the words, the chord names and how it is played ----------
  // T: what is written on a page, as { s, x, y, w, h } in the picture's own
  // pixels: the text, its left end, its baseline, its width and its size.
  var PLAYED = /^(rit|rall|ritard|a tempo|cresc|dim|decresc|accel|ten|legato|simile|molto|poco|sub|subito|dolce|espress|freely|slowly|gently|broadly|sempre|solo|tutti|unis|div|fine|d\. ?[cs]\.|to coda|coda)(?![a-z])/i, LOUD = /^(ppp|pp|p|mp|mf|f|ff|fff|sf|sfz|fp)$/;
  var CHORD = /^\(?[A-G](#|b)?(m|maj|min|M|dim|aug|sus|add|no|[0-9]|\+|-|\u00b0|\u00f8|\u0394|#|b|\(|\)|\/(?=[A-G2-9]))*(\/[A-G](#|b)?)?\)?$/;
  function plain(s) { return String(s || '').replace(/[\u266f\uE262]/g, '#').replace(/[\u266d\uE260]/g, 'b').replace(/[\u2019\u2018\u0092\uFFFD]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2010-\u2015\u2212]/g, '-').replace(/\u00a0/g, ' ').replace(/[\u0000-\u001f\uE000-\uF8FF]/g, ''); }
  function forward(P, x, y) { var u = x - P.w0 / 2, q = y - P.h0 / 2; return [(u * P.c + q * P.s + P.w0 / 2) * P.k, (-u * P.s + q * P.c + P.h0 / 2) * P.k]; }
  // Single words, each with its own place, in working pixels.
  function tokens(P, T) {
    var L = [];
    (T || []).forEach(function (t) {
      var s = plain(t.s); if (!s.trim()) return; var n = s.length, re = /\S+/g, m;
      while ((m = re.exec(s))) { var a = forward(P, t.x + t.w * m.index / n, t.y), b = forward(P, t.x + t.w * (m.index + m[0].length) / n, t.y); L.push({ s: m[0], x: a[0], x2: b[0], y: a[1], h: t.h * P.k, it: !!t.it }); }
    });
    return L;
  }
  function rows(L) {
    // A small figure set high belongs to the letter it is beside (A7).
    L.forEach(function (t) { var b = L.filter(function (q) { return q !== t && q.h > t.h * 1.12 && t.y < q.y - .15 * q.h && t.y > q.y - 1.1 * q.h && t.x > q.x && t.x - q.x2 < .35 * q.h && t.x - q.x2 > -.3 * q.h; })[0]; if (b) { t.y = b.y; t.sup = true; } });
    var R = []; L.slice().sort(function (a, b) { return a.y - b.y; }).forEach(function (t) { var r = R[R.length - 1]; if (r && Math.abs(r.y - t.y) < .4 * Math.max(t.h, r.h)) { r.L.push(t); r.y = (r.y * (r.L.length - 1) + t.y) / r.L.length; } else R.push({ y: t.y, h: t.h, L: [t] }); });
    R.forEach(function (r) { r.L.sort(function (a, b) { return a.x - b.x; }); }); return R;
  }
  // A sharp or a flat drawn beside a letter and not written in the text.
  function drawn(P, x0, x1, y, h) {
    var T = { d: P.d, w: P.w, h: P.h, free: true }, best = { s: .5, w: '' };
    [['sharp', '#'], ['flat', 'b']].forEach(function (k) { [.6, .75, .9, 1.05].forEach(function (z) { var R = raster(k[0], Math.round(z * h / (2.8 * S) * 20) / 20); for (var X = x0; X <= x1 - R.w * .35; X++) for (var Y = y - .95 * h; Y <= y - .1 * h; Y += 1) { var s = likely(T, R, X, Y, best.s); if (s > best.s) best = { s: s, w: k[1] }; } }); });
    return best.w;
  }
  // Names set in pieces ("C", a sharp drawn and not written, "m") put together.
  function names(P, r, key) {
    var out = [];
    function end(p, to) { if (/(^|\/)[A-G]$/.test(p.s) && !p.asked) { p.asked = true; p.s += drawn(P, Math.round(p.x2 + .02 * p.h), Math.round(Math.min(to, p.x2 + .95 * p.h)), p.y, p.h); } }
    r.L.forEach(function (t) {
      var p = out[out.length - 1], gap = p ? t.x - p.x2 : 9e9;
      if (p && gap >= .22 * p.h && gap < .85 * p.h && /(^|\/)[A-G]$/.test(p.s) && !/^[A-G]/.test(t.s)) { p.asked = false; end(p, t.x + .1 * p.h); if (/[#b]$/.test(p.s) || t.sup) { p.s += t.s; p.x2 = t.x2; return; } }
      if (p && gap < .85 * p.h && /\($/.test(p.s) && /^\d/.test(t.s)) { p.s += (/^(4|11)/.test(t.s) ? '#' : 'b') + t.s; p.x2 = t.x2; return; }
      if (p && (gap < .22 * p.h || t.sup && gap < .4 * p.h)) { p.s += t.s; p.x2 = t.x2; p.asked = false; return; }
      if (p) end(p, t.x); out.push({ s: t.s, x: t.x, x2: t.x2, y: t.y, h: t.h });
    });
    if (out.length) end(out[out.length - 1], 9e9);
    return { L: out };
  }
  // A dash drawn between two syllables, where it is not written as one.
  function dash(P, a, b) {
    var y0 = a.y - .55 * a.h, y1 = a.y - .12 * a.h, best = 0;
    for (var y = y0; y <= y1; y++) { var run = 0, top = 0; for (var x = a.x2 + 1; x < b.x - 1; x++) { if (sample(P.d, P.w, P.h, x, y) > P.ink * .45) { run++; top = Math.max(top, run); } else run = 0; } best = Math.max(best, top); }
    return best > .14 * a.h && best < 1.1 * a.h + 4 && best < (b.x - a.x2) * .98 + 2;
  }
  // Might a row be chord names? Most of it starts as they do.
  function maybe(r) { var n = r.L.filter(function (t) { return /^\(?[A-G]($|[^a-z]|m|sus|maj|min|dim|aug|add)/.test(t.s) || /^[m(\/\d#b]/.test(t.s) && t.s.length < 8; }).length; return n >= r.L.length * .7; }
  // Each in order to a place in order, as near as can be.
  function fit(L, C, near) {
    var n = L.length, m = C.length, INF = 1e9, D = [], F = [], i, j; if (!n || !m) return [];
    for (i = 0; i <= n; i++) { D.push(new Float64Array(m + 1).fill(INF)); F.push(new Uint8Array(m + 1)); }
    for (j = 0; j <= m; j++) D[0][j] = 0;
    for (i = 1; i <= n; i++) for (j = 0; j <= m; j++) {
      var a = j ? D[i][j - 1] : INF, b = j ? D[i - 1][j - 1] + near(L[i - 1], C[j - 1]) : INF, c = D[i - 1][j] + 6; // left without
      D[i][j] = Math.min(a, b, c); F[i][j] = D[i][j] === b ? 1 : D[i][j] === a ? 0 : 2;
    }
    var out = new Array(n).fill(-1); i = n; j = m; while (i > 0) { if (F[i][j] === 1) { out[i - 1] = j - 1; i--; j--; } else if (F[i][j] === 0 && j) j--; else i--; }
    return out;
  }
  // Where to go from here: "D.S. al Coda", "To Coda", "Fine"...
  var ROAD = /^(d\.? ?[sc]\.?|dal|da|segno|capo|al|to|coda|fine)[.,]?$/i;
  function roads(SY, g, L) {
    var at = [], line = ''; L.forEach(function (t) { at.push(line.length); line += t.s + ' '; });
    function find(re, k, al) { var m = re.exec(line); if (!m) return; var a = m.index + m[0].search(/\S/), z = a + m[0].trim().length, i = 0, j = 0; at.forEach(function (c, n) { if (c <= a) i = n; if (c < z) j = n; }); SY.roads.push({ k: k, al: al, g: g, x: L[i].x, x2: L[j].x2 }); }
    var al = /\bal(?:la)?\s+(coda|fine)\b/i.exec(line); al = al ? al[1].toLowerCase() : null;
    find(/(^|\s)d\. ?s\.?(?=\s)|\bdal\s+segno/i, 'ds', al); find(/(^|\s)d\. ?c\.?(?=\s)|\bda\s+capo/i, 'dc', al);
    find(/\bto\s+coda\b/i, 'to'); if (!/\b(al|alla|to)\s+coda\b/i.test(line)) find(/(^|\s)coda(?=\s)/i, 'coda');
    line = line.replace(/\bal\s+fine\b/gi, function (m) { return m.replace(/./g, '_'); }); find(/(^|\s)fine\.?(?=\s)/i, 'fine');
  }
  // One line of music as a picture, level and on white, with what is written
  // over and under it: for the words of a photograph, which are read apart.
  // Cut between two lines where the least is written, not half way: a chord
  // name or "To Coda" stands high over its own staff.
  function clear(P, x0, x1, a, z) {
    var mid = (a + z) / 2, best = mid, low = 1e9, N = [], y, k; a = Math.max(0, Math.round(a)); z = Math.min(P.h - 1, Math.round(z)); if (z - a < 3) return Math.round(mid);
    for (y = a; y <= z; y++) { var n = 0; for (var x = x0; x < x1; x += 2) if (P.d[y * P.w + x] > .4 * P.ink) n++; N.push(n); }
    // (in the middle of the widest band with nothing in it, so not between two verses)
    for (y = 0; y < N.length; y = k + 1) {
      for (k = y; N[k] < 3 && k + 1 < N.length && N[k + 1] < 3; k++);
      var c = Math.min(N[y], 40) - 1.2 * Math.min(3.5, (k - y) / S) + .25 * Math.abs(a + (y + k) / 2 - mid) / S; if (c < low) { low = c; best = a + Math.round((y + k) / 2); }
    }
    return best;
  }
  function crop(pg, si) {
    var P = pg.P, SY = pg.systems[si], x0 = Math.max(0, Math.round(SY.x0 - 2 * S)), x1 = Math.min(P.w, Math.round(SY.x1 + S));
    function first(Y) { return Y.staves[0].T.st.mid; } function last(Y) { return Y.staves[Y.staves.length - 1].T.st.mid; }
    function between(a, b) { var hi = a ? last(a) + 4.5 * S : first(b) - 15 * S, lo = b ? first(b) - 5 * S : last(a) + 15 * S; if (!a) lo = first(b) - 9 * S; if (!b) hi = last(a) + 9 * S; if (a && b && lo - hi > 14 * S) return null; return clear(P, x0, x1, hi, lo); }
    var A = pg.systems[si - 1], Z = pg.systems[si + 1];
    if (A && A.side !== SY.side) A = null; if (Z && Z.side !== SY.side) Z = null;
    var y0 = A && between(A, SY), y1 = Z && between(SY, Z); if (y0 == null) y0 = between(null, SY); if (y1 == null) y1 = between(SY, null);
    y0 = Math.max(0, Math.round(y0)); y1 = Math.min(P.h, Math.round(y1)); var w = x1 - x0, h = y1 - y0, g = new Uint8Array(w * h);
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) g[y * w + x] = 255 - Math.round(Math.min(1, P.d[(y + y0) * P.w + x + x0] / P.ink) * 255);
    return SY.crop = { g: g, w: w, h: h, x0: x0, y0: y0 };
  }
  // Rows of words somebody else read off such a picture ({ kind, y, verse,
  // pieces: [{ w, x }] }, in thousandths of it) as rows of ours.
  function heard(P, SY, R, belongs, up) {
    var c = SY.crop, K = []; SY.nums = []; SY.pairs = [];
    (R || []).forEach(function (r) {
      var y = c.y0 + (+r.y || 0) / 1000 * c.h, h = 1.7 * S, L = (r.pieces || []).filter(function (q) { return q && q.w; }).map(function (q) { var x = c.x0 + (+q.x || 0) / 1000 * c.w, w = String(q.w).length * .45 * h; return { s: plain(q.w).trim(), x: x - w / 2, x2: x + w / 2, y: y, h: h }; }).filter(function (t) { return t.s; }); if (!L.length) return;
      var g = belongs({ x: (SY.x0 + SY.x1) / 2, y: y }); for (var k = 1; k < 9 && g < 0; k++) { g = belongs({ x: (SY.x0 + SY.x1) / 2, y: y + k * S * .5 }); if (g < 0) g = belongs({ x: (SY.x0 + SY.x1) / 2, y: y - k * S * .5 }); }
      if (r.kind === 'title' || chinese(L)) return;
      if (r.verse && r.kind === 'lyrics' && !/^\d+[.)]?$/.test(L[0].s)) L.unshift({ s: String(r.verse).replace(/\D+$/, '') + '.', x: L[0].x - 2 * S, x2: L[0].x - S, y: y, h: h });
      // ("Glo-ry" given as one is two, each to a note of its own)
      if (r.kind === 'lyrics') L = [].concat.apply([], L.map(function (t) { var w = t.s.replace(/([^\W\d_])-(?=[^\W\d_])/g, '$1- ').split(' '), n = t.s.length, at = 0; return w.length < 2 ? [t] : w.map(function (q) { var o = { s: q, x: t.x + (t.x2 - t.x) * at / n, x2: t.x + (t.x2 - t.x) * (at + q.length) / n, y: t.y, h: t.h }; at += q.length; return o; }); }));
      K.push({ g: g, y: y, h: h, L: L, kind: r.kind });
    });
    sight(P, SY, K, up);
    // What was not found is moved as those that were found nearest to it.
    if (SY.pairs.length > 3) K.forEach(function (r) { if (!r.seen) { r.L.forEach(function (t) { var d = drift(SY, (t.x + t.x2) / 2); t.x += d; t.x2 += d; }); r.near = true; } });
    SY.ai = K.some(function (r) { return !r.seen && !r.near; });
    K.forEach(function (r) {
      var g = r.g, L = r.L, y = r.y, h = r.h, rough = !r.seen; if (g < 0) return;
      if (r.kind === 'chords') L.forEach(function (t) { t.s = t.s.replace(/\s+/g, ''); if (CHORD.test(t.s)) SY.names.push({ g: g, x: t.x, x2: t.x2, h: h, w: t.s, ai: rough }); });
      else if (r.kind === 'playing') roads(SY, g, L), L.forEach(function (t) { if (/^\d(?:\s*[.,&-]\s*\d)*\.?$/.test(t.s)) { SY.nums.push(t); return; } var b = /=\s*(?:c\.?|ca\.?)?\s*(\d{2,3})\b/.exec(t.s); if (b && g === 0) SY.bpm = +b[1]; else if (LOUD.test(t.s) || PLAYED.test(t.s) && t.s.length < 24) SY.played.push({ g: g, x: t.x, x2: t.x2, w: t.s, words: !LOUD.test(t.s), ai: rough }); });
      else if (g > 0) SY.lyr.push({ g: g, y: y, h: h, L: L, ai: true, seen: r.seen });
    });
  }
  // ---------- where the words of a picture stand ----------
  // Whoever reads the words of a picture says well what they are and badly
  // where: a note's width out and more, here one way and there the other. So
  // only the words are taken from them, in their order, and each is looked for
  // in the ink. The pieces of ink in the room over or between the staves:
  // letters, or whole words in a photograph; not what hangs from a staff, nor
  // the long thin things.
  function blobs(R) {
    var w = R.w, h = R.h, on = new Uint8Array(w * h), Q = [], out = [], i; for (i = 0; i < on.length; i++) on[i] = R.d[i] > .42 ? 1 : 0;
    for (i = 0; i < on.length; i++) {
      if (on[i] !== 1) continue; var b = { x: w, x2: 0, y: h, y2: 0, n: 0 }; Q.push(i); on[i] = 2;
      while (Q.length) { var k = Q.pop(), x = k % w, y = (k - x) / w; b.n++; if (x < b.x) b.x = x; if (x > b.x2) b.x2 = x; if (y < b.y) b.y = y; if (y > b.y2) b.y2 = y; for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) { var X = x + dx, Y = y + dy, q = Y * w + X; if (X >= 0 && X < w && Y >= 0 && Y < h && on[q] === 1) { on[q] = 2; Q.push(q); } } }
      b.w = b.x2 - b.x + 1; b.h = b.y2 - b.y + 1; if (b.n < 5 || !b.y || b.y2 === h - 1 || b.h > 2.6 * S || b.w > 9 * S || b.w > 1.2 * S && b.h < .3 * b.w && b.n < .4 * b.w * b.h) continue; out.push(b);
    }
    return out.sort(function (a, b) { return a.x - b.x; });
  }
  // How wide a word is to the next, by its letters.
  function wide(s) { var n = 0; String(s).replace(/^-+|-+$/g, '').split('').forEach(function (c) { n += /[iljt.,;:'!|()\u2019]/.test(c) ? .55 : /[frsI1\/-]/.test(c) ? .75 : /[mwMW]/.test(c) ? 1.6 : /[A-Z]/.test(c) ? 1.35 : 1; }); return Math.max(.5, n); }
  // The lines they are written on, from the top: where many of them end.
  function bases(B, h) {
    var H = new Float32Array(h + 1), F = new Float32Array(h + 1), out = [], y, k; B.forEach(function (b) { if (b.h > .4 * S && b.h < 2.1 * S) H[b.y2] += Math.max(1, Math.min(4, b.w / S)); });
    for (y = 0; y <= h; y++) for (k = -3; k <= 3; k++) if (H[y + k]) F[y] += H[y + k] * (1 - Math.abs(k) / 5);
    for (;;) { var best = 0, at = -1; for (y = 0; y <= h; y++) if (F[y] > best && !out.some(function (q) { return Math.abs(q.y - y) < 1.25 * S; })) { best = F[y]; at = y; } if (at < 0 || best < 1.6 || out.length && best < .06 * out[0].n) break; out.push({ y: at, n: best }); }
    return out.sort(function (a, b) { return a.y - b.y; });
  }
  // Words in order to pieces of ink in order: each to a run of them about as
  // wide as it should be, with room either side and none in it. Pieces between
  // two words are dashes, or something the reader of the words did not say.
  // (to: two places each should be about at one of, when that is known; other
  // things stand on such a line then, and count for little: `rest`, of its cost.)
  // (A verse's number is told of every line it is on, and printed on the first.)
  function numbered(t) { return /^\d+\.$/.test(t.s); }
  function seat(L, B, unit, to) {
    var n = L.length, m = B.length, D = [], F = [], i, j, k, W = L.map(function (t) { return wide(t.s) * unit; }), room = L.map(function (t) { return (/\s/.test(t.s) ? .95 : .32) * S; });
    function gap(j) { return j <= 0 || j >= m ? 9 * S : B[j].x - B[j - 1].far; }
    var far = 0; B.forEach(function (b, j) { far = j ? Math.max(far, b.x2) : b.x2; b.far = far; b.dash = b.h < .34 * S && b.w > .2 * S || b.h < .28 * S; });
    for (i = 0; i <= n; i++) { D.push(new Float64Array(m + 1).fill(1e9)); F.push(new Int16Array(m + 1)); }
    D[0][0] = 0;
    for (i = 0; i <= n; i++) for (j = 0; j <= m; j++) {
      var c = D[i][j]; if (c >= 1e9) continue;
      var over = j < m ? B[j].dash ? .05 : to ? .25 : 1.1 : 0; if (j < m && c + over < D[i][j + 1]) { D[i][j + 1] = c + over; F[i][j + 1] = 0; }
      var gone = i < n && numbered(L[i]) ? .4 : 3.2; if (i < n && c + gone < D[i + 1][j]) { D[i + 1][j] = c + gone; F[i + 1][j] = -1; }
      if (i < n) for (k = j + 1; k <= m; k++) {
        var x0 = B[j].x, x1 = B[k - 1].far, big = 0; for (var q = j + 1; q < k; q++) big = Math.max(big, gap(q)); var wd = x1 - x0 + 1; if (wd > 2.2 * W[i] + S || big > 1.1 * S + room[i]) break;
        var lg = Math.log(wd / W[i]), cost = c + 2.4 * Math.abs(lg) + 2.5 * lg * lg + 3 * Math.max(0, big / room[i] - 1) + (to ? Math.min(3, .14 * Math.min(Math.abs((x0 + x1) / 2 - to[i][0]), Math.abs((x0 + x1) / 2 - to[i][1])) / S) : 0) + 1.4 * Math.max(0, 1 - gap(j) / (.22 * S)) + 1.4 * Math.max(0, 1 - gap(k) / (.22 * S)); if (cost < D[i + 1][k]) { D[i + 1][k] = cost; F[i + 1][k] = k - j; }
      }
    }
    var rest = 0, out = new Array(n).fill(null); i = n; j = m; while (i > 0 || j > 0) { var f = F[i][j]; if (f > 0) { out[i - 1] = { x: B[j - f].x, x2: B[j - 1].far }; j -= f; i--; } else if (f < 0) i--; else { j--; if (j >= 0) rest += D[i][j + 1] - D[i][j]; } if (j < 0 || i < 0) break; }
    return { at: out, c: D[n][m], rest: rest };
  }
  // How far from where they were said to be the words around a place were found.
  function drift(SY, x) { var L = SY.pairs.slice().sort(function (a, b) { return Math.abs(a[0] - x) - Math.abs(b[0] - x); }).slice(0, 3).map(function (q) { return q[1] - q[0]; }); return L.length ? pct(L, .5) : 0; }
  // The rows somebody read ({ kind, y, L }) on a line of music, each word put
  // where it is. How far down a row is was no better said than how far across
  // its words are, so which row of ink it is, over which staff, is told by how
  // its words fit there; only that they come in that order is taken for true, and
  // the words in a row in theirs.
  // A word not found stands between its neighbours as it was said to.
  function sight(P, SY, K, up) {
    var st = SY.staves.map(function (s) { return s.T.st; }), X = (SY.x0 + SY.x1) / 2, Y = [];
    for (var g = 0; g <= st.length; g++) {
      var R = room(P, SY, g, up); if (!R) continue; var B = blobs(R), a = st[g - 1], b = st[g], q = a && a.at(X), z = b && b.at(X), t0 = a ? q.y + 4.2 * q.g : z.y - (up || 8) * z.g, t1 = b ? z.y - .2 * z.g : q.y + 12 * q.g;
      bases(B, R.h).forEach(function (l) { var mine = B.filter(function (b) { return b.y2 > l.y - 1.35 * S && b.y2 < l.y + .75 * S && b.y < l.y - .05 * S && b.y > l.y - 2 * S; }); if (mine.length) Y.push({ g: g, y: t0 + l.y / R.h * (t1 - t0) - .35 * S, x0: R.x0, B: mine }); });
    }
    if (!Y.length) return;
    function best(L, l, to) {
      var o = null, u = 0; [.45, .57, .7, .85, 1, 1.2, 1.4].forEach(function (k) { var one = seat(L, l.B, k * S, to); if (!o || one.c < o.c) o = one; });
      for (var turn = 0; turn < 2; turn++) { var rt = []; o.at.forEach(function (p, j) { if (p) rt.push((p.x2 - p.x + 1) / wide(L[j].s)); }); if (rt.length < 3) break; u = seat(L, l.B, pct(rt, .5), to); if (u.c <= o.c + .01) o = u; }
      return o;
    }
    function put(r, l, o) {
      var L = r.L; L.forEach(function (t, j) { t.was = (t.x + t.x2) / 2; t.at = o.at[j]; }); function mid(t) { return (t.at.x + t.at.x2) / 2 + l.x0; }
      L.forEach(function (t, j) {
        if (t.at) return; var p = null, n = null, i; for (i = j - 1; i >= 0 && !p; i--) if (L[i].at) p = L[i]; for (i = j + 1; i < L.length && !n; i++) if (L[i].at) n = L[i];
        var x = p && n && n.was > p.was ? mid(p) + (mid(n) - mid(p)) * (t.was - p.was) / (n.was - p.was) : p ? mid(p) + t.was - p.was : mid(n) + t.was - n.was, w = (t.x2 - t.x) / 2; t.x = x - w; t.x2 = x + w;
      });
      L.forEach(function (t) { if (t.at) { t.x = t.at.x + l.x0; t.x2 = t.at.x2 + l.x0; SY.pairs.push([t.was, (t.x + t.x2) / 2]); } delete t.at; delete t.was; });
      // (the rest of that line is still to be had: "rall." after a chord name)
      l.B = l.B.filter(function (b) { return !o.at.some(function (p) { return p && b.x >= p.x && b.x2 <= p.x2; }); });
      r.g = l.g; r.y = l.y; r.seen = true;
    }
    var rs = K.filter(function (r) { return r.kind !== 'playing'; }).sort(function (a, b) { return a.y - b.y; }), n = rs.length, m = Y.length, O = [], D = [], F = [], i, j;
    rs.forEach(function (r) { r.n = r.L.filter(function (t) { return !numbered(t); }).length || 1; O.push(Y.map(function (l) {
      var o = best(r.L, l), len = r.n, seen = o.at.filter(function (p, k) { return p && !numbered(r.L[k]); }).length; o.cost = seen < .6 * len ? 1e9 : Math.min(o.c, 1.5 * len) + .12 * Math.min(9, Math.abs(l.y - r.y) / S) + (r.kind === 'lyrics' && !l.g ? 3 : r.kind === 'chords' && l.g ? 1 : 0); return o;
    })); });
    for (i = 0; i <= n; i++) { D.push(new Float64Array(m + 1).fill(1e9)); F.push(new Int8Array(m + 1)); } for (j = 0; j <= m; j++) D[0][j] = 0;
    for (i = 1; i <= n; i++) for (j = 0; j <= m; j++) { var c0 = D[i - 1][j] + 1.5 * rs[i - 1].n, c1 = j ? D[i][j - 1] : 1e9, c2 = j ? D[i - 1][j - 1] + O[i - 1][j - 1].cost : 1e9; D[i][j] = Math.min(c0, c1, c2); F[i][j] = D[i][j] === c2 ? 1 : D[i][j] === c1 ? 2 : 0; }
    i = n; j = m; while (i > 0) { if (F[i][j] === 1) { put(rs[i - 1], Y[j - 1], O[i - 1][j - 1]); i--; j--; } else if (F[i][j] === 2) j--; else i--; }
    // How it is played, a word here and there: by then it is known how far
    // from where they stand the words were said to be.
    var N = K.filter(function (r) { return r.kind === 'playing'; }).sort(function (a, b) { return a.y - b.y; }), low = -1;
    N.forEach(function (r) {
      // (moved as the words by it were, or not at all: a row has its own error)
      var to = r.L.map(function (t) { var x = (t.x + t.x2) / 2; return [x, x + drift(SY, x)]; }), top = null;
      Y.forEach(function (l, j) { if (j <= low || !l.B.length) return; var o = best(r.L, l, to.map(function (x) { return [x[0] - l.x0, x[1] - l.x0]; })), len = r.L.length; if (o.at.filter(Boolean).length < .6 * len) return; o.cost = o.c / len + .1 * Math.min(12, Math.abs(l.y - r.y) / S); if (o.cost - o.rest / len < 1.7 && (!top || o.cost < top.o.cost)) top = { o: o, l: l, j: j }; });
      if (top) { put(r, top.l, top.o); low = top.j; }
    });
  }
  // Where on a line of music something is, in time. cols: every moment there is
  // a note or a rest at, on one staff or any, across the page.
  function placer(D, SY) {
    var bars = D.bars.filter(function (B) { return B.SY === SY; });
    function cols(which) { var C = []; bars.forEach(function (B) { B.staves.forEach(function (q, k) { if (which != null && k !== which) return; q.r.v.forEach(function (v) { v.ev.forEach(function (e, i) { if (v.r.on[i] == null) return; var X = e.hx + q.s.T.x0, z = C.filter(function (c) { return c.B === B && c.t === v.r.on[i]; })[0]; if (z) { if (!e.rest && z.rest) { z.x = X; z.rest = false; } } else C.push({ B: B, t: v.r.on[i], x: X, rest: !!e.rest }); }); }); }); }); return C.sort(function (a, b) { return a.x - b.x; }); }
    var any = cols(null);
    function left(B) { return B.b ? SY.bars[B.b - 1].xb : SY.x0; }
    // Over and between: at the note it stands over, or the beat.
    function when(x, sign) {
      var B = bars.filter(function (b) { return x > left(b) - .8 * S && x <= SY.bars[b.b].x + .2 * S; }).pop(); if (!B) return null;
      var C = any.filter(function (c) { return c.B === B; }), best = null; C.forEach(function (c) { var d = Math.abs(c.x - x); if (!best || d < best.d) best = { d: d, t: c.t }; }); if (!C.length) return { B: B, t: 0 };
      if (best.d < (sign ? .8 : 1.5) * S || x < C[0].x) return { B: B, t: x < C[0].x && best.d >= 1.5 * S ? 0 : best.t };
      var a = null, b = null; C.forEach(function (c) { if (c.x <= x) a = c; else if (!b) b = c; }); var xb = SY.bars[B.b].x, t = a.t + ((b ? b.t : B.len) - a.t) * (x - a.x) / ((b ? b.x : xb) - a.x);
      // (A sign begins on any half of a beat, a word on the beat.)
      return { B: B, t: Math.max(a.t, Math.min(B.len - 12, Math.round(t / (sign ? 12 : 24)) * (sign ? 12 : 24))) };
    }
    // Where a sign that goes on until x ends: at the note it runs up to, or
    // with its bar.
    function till(x) {
      var B = bars.filter(function (b) { return x > left(b) - .2 * S && x <= SY.bars[b.b].x + .8 * S; })[0]; if (!B) return null;
      var C = any.filter(function (c) { return c.B === B; }), a = null, b = null; C.forEach(function (c) { if (c.x <= x + .3 * S) a = c; else if (!b) b = c; });
      if (!a) return { B: B, t: 0 }; var bx = b ? b.x : SY.bars[B.b].x, bt = b ? b.t : B.len;
      if (bx - x < 2.2 * S || !(bx > a.x)) return { B: B, t: bt };
      if (x - a.x < .6 * S && a.t) return { B: B, t: a.t };
      return { B: B, t: Math.max(a.t + 6, Math.min(bt, Math.round((a.t + (bt - a.t) * (x - a.x) / (bx - a.x)) / 12) * 12)) };
    }
    return { cols: cols, any: any, when: when, till: till, bars: bars };
  }
  function text(D, pages) {
    pages.forEach(function (pg, pi) {
      if (!pg || !pg.text && !pg.read) return;
      var P = pg.P, all = pg.text ? tokens(P, pg.text) : [], S0 = pg.systems;
      S0.forEach(function (SY, si) {
        var bars = D.bars.filter(function (B) { return B.SY === SY; }), st = SY.staves.map(function (s) { return s.T.st; }), prev = si ? S0[si - 1] : null, next = S0[si + 1];
        if (prev && prev.side !== SY.side) prev = null; if (next && next.side !== SY.side) next = null;
        SY.lyr = []; SY.names = []; SY.played = []; SY.roads = [];
        function yOf(k, x, line) { var a = st[k].at(x); return a.y + line * a.g; }
        function belongs(t) {
          for (var k = 0; k < st.length; k++) { var top = yOf(k, t.x, 0), bot = yOf(k, t.x, 4); if (t.y < top + .3 * S) { if (!k) { var up = prev ? (prev.staves[prev.staves.length - 1].T.st.at(t.x).y + 4 * S + top) / 2 : top - 12 * S; return t.y > Math.min(up, top - 6 * S) && t.y > top - 13 * S ? 0 : -1; } return k; } if (t.y < bot + .4 * S) return -1; }
          var b2 = yOf(st.length - 1, t.x, 4), dn = next ? (next.staves[0].T.st.at(t.x).y + b2) / 2 + 1 : b2 + 10 * S; return t.y < dn && t.y < b2 + 12 * S ? st.length : -1;
        }
        if (pg.read) {
          var mid = (SY.x0 + SY.x1) / 2, q0 = st[0].at(mid), over = prev ? prev.staves[prev.staves.length - 1].T.st.at(mid) : null;
          if (!SY.crop) return; heard(P, SY, pg.read[si], belongs, Math.max(3, Math.min(13, (q0.y - (over ? over.y + 5 * over.g : 0)) / q0.g)));
          // (Its places are rough, so the numbers go to the brackets in order.)
          var bk = SY.ends.filter(function (e) { return !e.cont; }), nb = SY.nums.sort(function (a, b) { return a.x - b.x; }); if (bk.length === nb.length) bk.forEach(function (e, i) { e.no = nb[i].s.match(/\d/g).map(Number); });
          return;
        }
        var gaps = {}; all.forEach(function (t) { var g = belongs(t); if (g >= 0 && t.x2 > SY.x0 + .5 * S && t.x < SY.x1 + S) (gaps[g] = gaps[g] || []).push(t); });
        Object.keys(gaps).forEach(function (g) {
          g = +g; var R = rows(gaps[g]);
          if (g === 0) SY.ends.forEach(function (e) { var a = st[0].at(e.x), t = gaps[0].filter(function (t) { return /^\d/.test(t.s) && t.x > e.x - .6 * S && t.x < e.x + 2.6 * S && Math.abs(t.y - (a.y + (e.y + 1.3) * a.g)) < 1.7 * S; })[0]; if (t) e.no = (t.s.match(/\d/g) || []).map(Number); });
          R.forEach(function (r) {
            roads(SY, g, r.L);
            var line = r.L.map(function (t) { return t.s; }).join(' '), nm = maybe(r) ? names(P, r, SY.key) : { L: r.L }, ok = nm.L.filter(function (t) { return CHORD.test(t.s) && t.s.length < 16; }).length;
            // How it is played: known words, or p and f by themselves.
            var rest = [], pl = null;
            r.L.forEach(function (t, i) { var tail = r.L.slice(i, i + 2).map(function (q) { return q.s; }).join(' '), can = t.it || g === 0 || r.L.length < 4; if (LOUD.test(t.s) && r.L.length < 6) { SY.played.push({ g: g, x: t.x, w: t.s }); pl = null; } else if (can && (PLAYED.test(tail) || PLAYED.test(t.s)) || pl && t.it && t.x - pl.x2 < t.h) { if (pl && t.x - pl.x2 < .8 * t.h) { pl.w += ' ' + t.s; pl.x2 = t.x2; } else SY.played.push(pl = { g: g, x: t.x, x2: t.x2, w: t.s, words: true }); } else { rest.push(t); pl = null; } });
            var bpm = /=\s*(?:c\.?|ca\.?)?\s*(\d{2,3})\b/.exec(line); if (bpm && g === 0) SY.bpm = +bpm[1];
            if (ok && ok >= nm.L.length * .7) { nm.L.forEach(function (t) { if (CHORD.test(t.s)) SY.names.push({ g: g, x: t.x, x2: t.x2, h: t.h, w: t.s }); }); return; }
            if (!rest.length || !/[a-z]{2}|^[AIO]\b/.test(rest.map(function (t) { return t.s; }).join(' ')) || bpm) return;
            if (g === 0) return; // over the top staff: a title, a tempo, a bar's number
            SY.lyr.push({ g: g, y: r.y, h: r.h, L: rest });
          });
        });
      });
      // The words are set in one size: another is a composer's or a printer's.
      var hs = []; S0.forEach(function (SY) { SY.lyr.forEach(function (r) { r.L.forEach(function () { hs.push(r.h); }); }); }); var big = pct(hs, .5);
      S0.forEach(function (SY) {
        SY.lyr = SY.lyr.filter(function (r) { return Math.abs(r.h - big) < .2 * big; });
        // Under the staff that is sung: the one most lines of words are under.
        var by = {}; SY.lyr.forEach(function (r) { by[r.g] = (by[r.g] || 0) + r.L.length; }); var g = +Object.keys(by).sort(function (a, b) { return by[b] - by[a]; })[0] || 0;
        SY.sung = Math.max(0, g - 1); SY.rows = SY.lyr.filter(function (r) { return r.g === g; }).sort(function (a, b) { return a.y - b.y; });
      });
    });
    D.sys.forEach(function (SY) {
      if (!SY.rows) return;
      var bars = D.bars.filter(function (B) { return B.SY === SY; }), P = pages[SY.page].P;
      var cols = placer(D, SY).cols, sung = cols(SY.sung).filter(function (c) { return !c.rest; }), any = cols(null);
      SY.rows.forEach(function (r) {
        var L = [], no = null;
        r.L.forEach(function (t) {
          var p = L[L.length - 1], s = t.s; var m = !L.length && /^\(?(\d+(?:[-,]\d+)*)[.)]{0,2}$/.exec(s); if (m) { no = m[1]; return; }
          m = !L.length && /^\(?(\d+(?:[-,]\d+)*)(?:\.\)|[.)])(.+)$/.exec(s); if (m) { no = m[1]; t = { s: m[2], x: t.x + (t.x2 - t.x) * .3, x2: t.x2, y: t.y, h: t.h }; s = m[2]; }
          if (/^[-_.]+$/.test(s)) { if (p && /^-+$/.test(s)) p.hy = true; return; }
          s = s.replace(/_+$/, ''); var hy = /[a-z']-$/i.test(s); s = s.replace(/-$/, ''); if (!s) return;
          if (/^-/.test(s)) { if (p) p.hy = true; s = s.replace(/^-+/, ''); }
          L.push({ s: s, x: t.x, x2: t.x2, y: t.y, h: t.h, hy: hy });
        });
        if (!r.ai) L.forEach(function (t, i) { if (!t.hy && L[i + 1] && /[a-z']$/i.test(t.s) && /^[a-z']/.test(L[i + 1].s) && dash(P, t, L[i + 1])) t.hy = true; });
        r.no = no; r.T = L;
      });
      function dist(t, c) { return Math.min(Math.abs((t.x + t.x2) / 2 - c.x), Math.abs(t.x + .5 * S - c.x) + .15 * S) / S; }
      // Read by somebody else, the places are only roughly right -- all of them
      // stretched or shifted alike. The stretch that sets the syllables on the
      // notes is the one meant.
      if (SY.ai) {
        var use = SY.rows.length ? SY.rows.map(function (r) { return r.T; }) : SY.names.length > 2 ? [SY.names] : [], C = SY.rows.length ? sung : any, best = null, c0 = SY.crop;
        if (use.length && C.length) for (var k = .8; k <= 1.56; k += .04) for (var o = -.12; o <= .1201; o += .02) {
          var c = 0; use.slice(0, 2).forEach(function (L) { var M = L.map(function (t) { var m = c0.x0 + ((t.x + t.x2) / 2 - c0.x0) * k + o * c0.w, w = (t.x2 - t.x) / 2; return { x: m - w, x2: m + w }; }), at = fit(M, C, dist); M.forEach(function (t, i) { c += at[i] < 0 ? 6 : Math.min(6, dist(t, C[at[i]])); }); });
          c += Math.abs(k - 1) * .4 + Math.abs(o) * 2; if (!best || c < best.c) best = { c: c, k: k, o: o };
        }
        if (best) SY.rows.map(function (r) { return r.T; }).concat([SY.names, SY.played]).forEach(function (L) { L.forEach(function (t) { var m = c0.x0 + ((t.x + t.x2) / 2 - c0.x0) * best.k + best.o * c0.w, w = (t.x2 - t.x) / 2; t.x = m - w; t.x2 = m + w; }); });
      }
      var when = placer(D, SY).when;
      SY.rows.forEach(function (r) {
        var at = fit(r.T, sung, dist);
        r.words = r.T.map(function (t, i) { var c = at[i] >= 0 ? sung[at[i]] : null; if (!c || Math.abs((t.x + t.x2) / 2 - c.x) > 3.2 * S && Math.abs(t.x - c.x) > 3.2 * S) c = null;
          // (its note was not read, but where it stands is known)
          if (!c && (r.seen || !r.ai)) c = when((t.x + t.x2) / 2); return { w: t.s + (t.hy ? '-' : ''), B: c && c.B, t: c && c.t }; });
      });
      SY.names.forEach(function (n) {
        var a = when(n.ai ? (n.x + n.x2) / 2 : n.x + .55 * S); if (a) { n.B = a.B; n.t = a.t; }
      });
      SY.played.forEach(function (n) { var a = when(n.x + (n.words ? .5 : .8) * S); if (a) { n.B = a.B; n.t = a.t; } });
    });
    return D;
  }

  // ---------- parts, as the app keeps them ----------
  var MAJ = ['Cb', 'Gb', 'Db', 'Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#'], MIN = ['Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#', 'G#', 'D#', 'A#'];
  function keyName(n, minor) { return minor ? MIN[n + 7] + 'm' : MAJ[n + 7]; }
  // How many signs a key has, by its name ("G# / Ab" in the library's way).
  function signsOf(k) {
    var best = null; String(k || '').split('/').forEach(function (h) { var m = /^\s*([A-G])\s*([#b\u266f\u266d]?)\s*(m(?!aj)|min)?/i.exec(h); if (!m) return; var nm = m[1].toUpperCase() + (m[2] === '\u266f' ? '#' : m[2] === '\u266d' ? 'b' : m[2]), i = (m[3] ? MIN : MAJ).indexOf(nm); if (i >= 0 && (!best || Math.abs(i - 7) < Math.abs(best.n))) best = { n: i - 7, minor: !!m[3] }; });
    return best;
  }
  // Which staves are the right hand's and the left's: the two played together,
  // a hymn's two, or the only one there is; or the line that is sung.
  function hands(SY, part) {
    var n = SY.staves.length, k = -1; SY.staves.forEach(function (s, i) { if (s.paired && SY.staves[i + 1] && SY.staves[i + 1].paired) k = i; });
    if (part === 'tune' && (n > 2 || k < 0 || SY.rows && SY.rows.length)) return [SY.sung || 0, -1];
    if (k >= 0) return [k, k + 1]; if (n === 1) return [0, -1]; return [n - 2, n - 1];
  }
  function letters(s) { return String(s || '').toLowerCase().normalize ? String(s || '').toLowerCase().normalize('NFD').replace(/[^\p{L}\p{N}]/gu, '') : String(s || '').toLowerCase().replace(/[^a-z0-9]/g, ''); }
  // Where a section's words are among those sung: the longest likeness.
  function find(a, B, from) {
    var n = a.length, m = B.length, prev = new Int16Array(m + 1), ps = new Int32Array(m + 1), best = { v: 0 };
    for (var i = 1; i <= n; i++) {
      var cur = new Int16Array(m + 1), cs = new Int32Array(m + 1);
      for (var j = from + 1; j <= m; j++) { var d = prev[j - 1] + (a[i - 1] === B[j - 1].c ? 2 : -2), u = prev[j] - 2, l = cur[j - 1] - 2, v = d, s = prev[j - 1] > 0 ? ps[j - 1] : j; if (u > v) { v = u; s = ps[j]; } if (l > v) { v = l; s = cs[j - 1]; } if (v < 0) { v = 0; s = 0; } cur[j] = v; cs[j] = s; if (v > best.v) best = { v: v, a: s - 1, b: j - 1 }; }
      prev = cur; ps = cs;
    }
    best.share = n ? best.v / 2 / n : 0; return best;
  }
  // ...the first time it is sung: another later may be a letter liker.
  function soonest(a, B, from) {
    var r = find(a, B, from); if (r.share <= .5) return r;
    for (var g = 0; g < 9; g++) { var q = r.a - from > a.length * .5 ? find(a, B.slice(0, r.a), from) : null; if (!q || q.share < Math.max(.5, r.share - .13)) break; r = q; }
    return r;
  }
  // ---------- the order it is played in ----------
  // The sign a "D.S." goes back to, by its shape, over the staff where a bar
  // begins: the one most like it.
  function segno(D, pages, before) {
    var best = null;
    D.sys.forEach(function (SY) {
      var L = D.bars.filter(function (B) { return B.SY === SY && B.i <= before; }); if (!L.length) return;
      var st = SY.staves[0].T.st, R = room(pages[SY.page].P, SY, 0, 9); if (!R) return; R.free = true;
      L.forEach(function (B) {
        var x = (B.b ? SY.bars[B.b - 1].xb : SY.x0) - R.x0;
        [.7, .8, .9, 1, 1.1].forEach(function (k) { var Z = raster('segno', k); for (var X = Math.max(0, Math.round(x - 3 * S)); X <= x + (B.b ? 4.6 : 9) * S; X += 2) for (var y = Math.round(1.2 * S); y < R.h - S; y += 2) { if (at(R, X, y) < .3) continue; var s = likely(R, Z, X, y, best ? best.s : .5); if (s > (best ? best.s : .5)) best = { s: s, B: B }; } });
      });
    });
    return best && best.B;
  }
  // What is written once and played again, marked on the bars: B.from and
  // B.shut (a repeat begins, ends), B.end (the bracket it is under), B.rp (the
  // repeat it is in: { a, backs, z, ends, times, verses: a line of words for
  // each time }); and D.go, the way round by "D.S. al Coda".
  function plan(D, pages) {
    var L = D.bars, last = null, open = null, R = D.reps = [], out = 0, i, k;
    function left(B) { return B.b ? B.SY.bars[B.b - 1].xb : B.SY.x0; }
    function right(B) { return B.SY.bars[B.b].x; }
    L.forEach(function (B, i) { B.i = i; B.rp = B.end = null; var p = L[i - 1], bar = B.SY.bars[B.b]; B.from = B.b ? !!B.SY.bars[B.b - 1].from : !!(B.SY.from || p && p.SY.bars[p.b].from); B.shut = !!bar.shut; });
    D.sys.forEach(function (SY) {
      var mine = L.filter(function (B) { return B.SY === SY; });
      SY.ends.forEach(function (e) {
        // (one that opens a line begins after its clef and key)
        var bs = mine.filter(function (B) { return (left(B) > e.x - 1.7 * S || !B.b && e.x - left(B) < 12 * S && e.x < right(B) - 2 * S) && left(B) < e.x2 - S; }), K = null;
        if (e.cont) { if (!open) return; K = open; bs = mine.filter(function (B) { return left(B) < e.x2 - S && (!B.end || B.end === K); }); } else if (bs.length) K = { no: e.no && e.no.length ? e.no : null, bars: [] };
        if (!K) return; bs.forEach(function (B) { if (!B.end) { B.end = K; K.bars.push(B); } }); open = e.on ? K : null;
      });
      if (!SY.ends.length) open = null;
    });
    // Two brackets side by side are a repeat, whether or not its dots were seen.
    L.forEach(function (B, i) { var n = L[i + 1]; if (B.end && n && n.end && n.end !== B.end && !B.shut) B.shut = true; });
    function rowsAt(B) { return (B.SY.rows || []).filter(function (r) { return r.words && r.words.some(function (w) { return w.B === B; }); }).length; }
    var a = 0;
    for (i = 0; i < L.length; i++) {
      if (L[i].from) a = i; if (!L[i].shut) continue;
      var r = { a: a, backs: [i], ends: [], z: i, rows: 0 };
      if (L[i].end) { r.ends.push(L[i].end); while (L[r.z + 1] && L[r.z + 1].end && r.ends.indexOf(L[r.z + 1].end) < 0) { var e = L[r.z + 1].end; r.ends.push(e); r.z = e.bars[e.bars.length - 1].i; if (L[r.z].shut) r.backs.push(r.z); else break; } }
      for (k = r.a; k <= r.z; k++) { L[k].rp = r; if (!L[k].end) r.rows = Math.max(r.rows, rowsAt(L[k])); }
      R.push(r); a = r.z + 1; i = r.z;
    }
    L.forEach(function (B) { if (!B.rp) out = Math.max(out, rowsAt(B)); });
    R.forEach(function (r) {
      // Brackets nobody numbered: the first time, the second...; under more
      // verses than brackets, the first is for all but the last.
      r.ends.forEach(function (e, i) { if (e.no) return; e.no = [i + 1]; if (r.ends.length === 2 && r.rows > 2 && out < 2) { e.no = []; for (var v = i ? r.rows : 1; v <= (i ? r.rows : r.rows - 1); v++) e.no.push(v); } });
      var most = Math.max.apply(null, [0].concat.apply([0], r.ends.map(function (e) { return e.no; })));
      r.verses = r.rows > 1 && (out < 2 || most === r.rows); r.times = Math.min(8, Math.max(2, most || (r.verses ? r.rows : 2)));
    });
    // The way round.
    D.go = null; var J = null, to = [], coda = null, fine = [];
    function under(SY, m) { var mine = L.filter(function (B) { return B.SY === SY; }); return mine.filter(function (b) { return m > left(b); }).pop() || mine[0]; }
    D.sys.forEach(function (SY, si) {
      var mine = L.filter(function (B) { return B.SY === SY; }); if (!mine.length) return;
      (SY.roads || []).forEach(function (q) {
        var m = (q.x + q.x2) / 2, N = D.sys[si + 1], low = q.g === SY.staves.length && N && N.page === SY.page, B = under(SY, m);
        if (q.k === 'ds' || q.k === 'dc') J = J || { B: B, k: q.k, al: q.al, or: low ? under(N, m) : null }; else if (q.k === 'to') to.push(low ? under(N, m) : B); else if (q.k === 'fine') fine.push(B);
        else if (q.k === 'coda') coda = (low ? L.filter(function (b) { return b.SY === N; }) : mine).slice().sort(function (b, c) { return Math.abs(left(b) - q.x) - Math.abs(left(c) - q.x); })[0];
      });
    });
    if (!J) return D;
    // Written between two lines of music, it is the one's under it or the
    // other's over it: the one that ends in a double bar, with the coda next.
    function ends(B) { var b = B.SY.bars[B.b]; return (b.dbl || b.thick > .4 ? 1 : 0) + (coda && coda.i === B.i + 1 ? 2 : 0); }
    if (J.or && ends(J.or) > ends(J.B)) J.B = J.or;
    var back = J.k === 'dc' ? L[0] : D.segno || (D.segno = pages && segno(D, pages, J.B.i)); if (!back) return D;
    var off = J.al === 'coda' ? to.filter(function (B) { return B.i >= back.i && B.i < J.B.i; })[0] : null, on = coda && coda.i > J.B.i ? coda : L[J.B.i + 1], stop = J.al === 'fine' ? fine.filter(function (B) { return B.i >= back.i; })[0] : null;
    if (J.al === 'coda' && !(off && on) || J.al === 'fine' && !stop) return D;
    D.go = { at: J.B, to: back, off: off, on: on, stop: stop, words: (J.k === 'ds' ? 'D.S.' : 'D.C.') + (J.al ? ' al ' + (J.al === 'coda' ? 'Coda' : 'Fine') : '') };
    return D;
  }
  // Every bar as it comes: [{ B, v: whose line of words, r, pass, gone: after
  // the way back }].
  function play(D) {
    var L = D.bars, G = D.go, out = [], i = 0, pass = 1, gone = false, cur = null, guard = L.length * 12 + 20;
    while (i < L.length && guard--) {
      var B = L[i], r = B.rp; if (r !== cur) { if (cur !== 0) pass = 1; cur = r; }
      if (B.end && r && B.end.no.indexOf(pass) < 0) { i = B.end.bars[B.end.bars.length - 1].i + 1; continue; }
      out.push({ B: B, v: r && r.verses ? pass - 1 : null, r: r, pass: pass, gone: gone });
      if (gone && G.off === B) { i = G.on.i; continue; }
      if (gone && G.stop === B) break;
      if (r && !gone && pass < r.times && r.backs.indexOf(i) >= 0) { pass++; i = r.a; continue; }
      if (G && !gone && G.at === B) { gone = true; i = G.to.i; pass = L[i].rp ? L[i].rp.times : 1; cur = 0; continue; }
      i++;
    }
    return out;
  }

  // D: what was read. o: { part, key (the song's), secs: [{ at, name, text }]
  // in the order sung, words (the song's own, to join syllables by), bpm }.
  function parts(D, o, pages) {
    o = o || {}; plan(D, pages); var known = {}, V = 1;
    (o.words || '').toLowerCase().replace(/[^\p{L}\p{N}'\s-]/gu, ' ').split(/[\s-]+/).forEach(function (w) { if (w) known[letters(w)] = true; });
    // The words by verse: a line of them over all the verses is every verse's.
    function rowOf(SY, v) {
      var R = SY.rows || []; if (!R.length) return null;
      var r = R.filter(function (q) { var m = /^(\d+)(?:[-,](\d+))?/.exec(q.no || ''); return m && v + 1 >= +m[1] && v + 1 <= +(m[2] || m[1]); })[0];
      return r || (R.some(function (q) { return q.no && /\d/.test(q.no); }) && R.every(function (q) { return q.no; }) ? R[R.length - 1] : R[v] || (R.length === 1 ? R[0] : null));
    }
    D.sys.forEach(function (SY) { if (D.bars.some(function (B) { return B.SY === SY && !(B.rp && B.rp.verses); })) V = Math.max(V, (SY.rows || []).length); }); V = Math.min(V, 8);
    // Bars in some order as one line of time, everything on them in its place:
    // M the bars (halves of one put together), N notes, W words by verse, O
    // chord names, Y how it is played, Z repeats as they are signed.
    function lay(E, whole) {
      var M = [], tm = 0, X = { M: M, N: [], W: [], O: [], Y: [], Z: [], E: E, bpm: 0 };
      E.forEach(function (e, i) {
        var B = e.B, q = E[i - 1], p = M[M.length - 1]; e.off = 0;
        if (!i && B.len < B.BL && !whole) e.off = B.BL - B.len;
        else if (q && q.B.len < q.B.BL && !q.off && q.B.len + B.len === B.BL) e.off = q.B.len;
        if (!i || !e.off) { M.push(p = { no: B.no, bar: B.BL / 6, meter: B.meter, key: B.key, t: tm, L: [], pick: !i && e.off ? B.len / 6 : 0 }); tm += p.bar; }
        p.L.push(e); e.at = p.t + e.off / 6; e.m = M.length - 1; e.i = i;
      });
      E.forEach(function (e, i) {
        var B = e.B, SY = B.SY, H = hands(SY, o.part);
        B.notes.forEach(function (n) {
          var h = H.indexOf(n.st); if (h < 0) return;
          // Held on from the note before: unless another bar came before this time.
          if (n.held && (n.held.B === B || E[i - 1] && E[i - 1].B === n.held.B)) return;
          var s = e.at + n.t / 6, z = s + n.d / 6, q = n, j = i; for (var g = 0; q.tie && g < 40; g++) { q = q.tie; if (q.B !== E[j].B) { if (!E[j + 1] || E[j + 1].B !== q.B) break; j++; } z = E[j].at + (q.t + q.d) / 6; }
          var one = { m: n.m, s: s, d: z - s, h: h ? 'l' : 'r', r: n.alt - keyAlt(B.key, n.step) }; if (n.g) one.g = n.g; X.N.push(one);
        });
        if (SY.bpm && !X.bpm) X.bpm = SY.bpm;
        (SY.names || []).forEach(function (n) { if (n.B === B) X.O.push({ t: e.at + n.t / 6, w: n.w }); });
        // The hands' own swells: between their staves, or under them; over
        // them, when nothing else is printed over them.
        (SY.hairs || []).forEach(function (h) {
          if (h.on || h.B !== B || !h.E || !(h.g === H[0] + 1 || H[1] >= 0 && h.g === H[1] + 1 || h.g === 0 && H[0] === 0)) return;
          var j = i; while (E[j].B !== h.E && E[j + 1] && E[j + 1].B.i === E[j].B.i + 1 && j < i + 9) j++;
          var t = e.at + h.t / 6, z = E[j].at + (E[j].B === h.E ? h.e : E[j].B.len) / 6; if (z - t < 1 || X.Y.some(function (q) { return q.e && q.w === h.w && q.t < z && t < q.e; })) return; X.Y.push({ t: t, w: h.w, e: z });
        });
        (SY.played || []).forEach(function (n) {
          if (n.B !== B || D.go && n.words && n.w.split(' ').every(function (w) { return ROAD.test(w); })) return; var t = e.at + n.t / 6; if (n.g > H[0] + 1 || X.Y.some(function (q) { return q.w === n.w && Math.abs(q.t - t) < 8; })) return;
          X.Y.push(n.g === H[0] + 1 && H[1] >= 0 ? { t: t, w: n.w } : { t: t, w: n.w, u: 1 });
        });
        // Signed as it is printed, where a sign falls on a bar line.
        var r = e.sign && e.r; if (!r) return; var full = e.off + B.len === B.BL;
        if (B.i === r.a && !e.off && (B.from || i)) X.Z.push({ t: e.at, k: 'from' });
        if (r.backs.indexOf(B.i) >= 0 && full) X.Z.push(r.times > 2 && !r.ends.length ? { t: M[e.m].t + M[e.m].bar, k: 'back', n: r.times } : { t: M[e.m].t + M[e.m].bar, k: 'back' });
        if (B.end && B.end.bars[0] === B && !e.off) { var y = i; while (E[y + 1] && E[y + 1].B.end === B.end) y++; X.Z.push({ t: e.at, k: 'end', e: M[E[y].m].t + M[E[y].m].bar, w: B.end.no.join(', ') + '.' }); }
      });
      // Struck by both hands or two voices at once, a note is one note.
      var seen = {}; X.N = X.N.filter(function (n) { var k = n.m + ':' + n.s.toFixed(2); if (seen[k]) { seen[k].d = Math.max(seen[k].d, n.d); if (n.g) seen[k].g = n.g; return false; } seen[k] = n; return true; });
      for (var v = 0; v < V; v++) {
        var S1 = []; E.forEach(function (e) {
          var r = rowOf(e.B.SY, e.v != null ? e.v : v); if (!r || !r.words) return;
          r.words.forEach(function (w, i) { if (w.B !== e.B) return; var nx = r.words[i + 1], s = w.w.trim(); if (nx && !/-$/.test(s) && /[\p{L}']$/u.test(s) && known[letters(s + nx.w)] && !(known[letters(s)] && known[letters(nx.w)])) s += '-'; S1.push({ t: e.at + w.t / 6, w: s }); });
        });
        X.W.push(S1);
      }
      return X;
    }
    var E0 = D.bars.map(function (B) { return { B: B, v: B.rp && B.rp.verses ? 0 : null, r: B.rp, sign: true }; }), X0 = lay(E0), X = lay(play(D)), M = X.M;
    if (!M.length) return { parts: [], bars: 0 };
    var count = {}; X0.M.forEach(function (p) { count[p.key] = (count[p.key] || 0) + 1; }); var home = +X0.M[X0.M.length > 2 ? 1 : 0].key, bpm = X0.bpm;
    var mine = signsOf(o.key), minor = !!(mine && mine.minor), step = 0;
    if (mine) { step = ((home - mine.n) * 7 % 12 + 12) % 12; if (step > 6) step -= 12; }
    // Which bars are which section's.
    var streams = X.W.map(function (L) { var B = []; L.forEach(function (w) { letters(w.w).split('').forEach(function (c) { B.push({ c: c, t: w.t }); }); }); return B; });
    function barAt(t) { for (var i = M.length - 1; i > 0; i--) if (t >= M[i].t - .01) return i; return 0; }
    var P = [], after = 0, use = 0;
    (o.secs || []).forEach(function (sec) {
      var a = letters(sec.text).split('').slice(0, 900); if (a.length < 8) return; var got = null;
      // On from where the last one ended, if it is there; else a part that is
      // played again.
      [after, 0].forEach(function (from, again) { if (got) return; streams.forEach(function (B, v) { var f = 0; while (f < B.length && B[f].t < from - .01) f++; var r = soonest(a, B, f); if (r.share > .5 && (!got || r.share > got.share + (v === use ? -.04 : .04))) { got = { share: r.share, v: v, t0: B[r.a].t, t1: B[r.b].t }; } }); if (got && again) got.again = true; });
      if (!got) return;
      // Its first words may be sung into the bar before it.
      var b0 = barAt(got.t0), lead = got.t0 - M[b0].t; if (!M[b0].pick && lead >= M[b0].bar * .5 && b0 < M.length - 1 && got.t1 >= M[b0 + 1].t) b0++;
      P.push({ at: sec.at, name: sec.name, v: got.v, a: b0, b: barAt(got.t1), share: got.share, t1: got.t1 }); use = got.v; after = got.t1 + .5;
    });
    // To the next one's start; what comes before them all is the intro.
    var starts = P.map(function (p) { return p.a; }).concat([M.length]).sort(function (x, y) { return x - y; });
    P.forEach(function (p) { var nx = starts.filter(function (s) { return s > p.a; })[0]; if (nx > p.b) p.b = nx - 1; else p.b = Math.max(p.b, p.a); });
    var first = P.length ? starts[0] : 0; if (first > 0) P.unshift({ at: (o.intro || ''), name: 'Intro', v: 0, a: 0, b: first - 1 });
    if (!P.length) P.push({ at: '', name: 'Whole sheet', v: 0, a: 0, b: M.length - 1 });
    // Bars i to j of a line of time, verse v, as a passage.
    function cut(X, i, j, v) {
      var M = X.M, t0 = M[i].t, t1 = M[j].t + M[j].bar, inn = function (x) { return x.t >= t0 - .01 && x.t < t1 - .01; }, mv = function (x) { return Object.assign({}, x, { t: x.t - t0 }); };
      var q = { meter: M[i].meter, bpm: bpm || o.bpm || 80, bars: j - i + 1, step: step,
        notes: X.N.filter(function (n) { return n.s >= t0 - .01 && n.s < t1 - .01; }).map(function (n) { var x = { m: n.m, s: n.s - t0, d: Math.min(n.d, t1 - n.s), h: n.h }; if (n.r) x.r = n.r; if (n.g) x.g = n.g; return x; }),
        words: (X.W[v] || []).filter(inn).map(mv), over: X.O.filter(inn).map(mv), dyn: X.Y.filter(inn).map(function (x) { var y = mv(x); if (x.e) y.e = Math.min(x.e, t1) - t0; return y; }) };
      var Z = X.Z.filter(function (x) { return x.k === 'back' ? x.t > t0 + .01 && x.t < t1 + .01 : inn(x); }).map(function (x) { var y = mv(x); if (x.e) y.e = Math.min(x.e, t1) - t0; return y; }); if (Z.length) q.rep = Z;
      if (M[i].pick) q.pick = M[i].pick;
      if (M[i].key !== home || !mine) q.key = keyName(M[i].key, minor);
      q.k = keyName(M[i].key, minor);
      return q;
    }
    // Bars read with trouble: what was seen in them does not add up to a bar,
    // or only with a good deal left out. Nearly every one of them has
    // something wrong in it; of the rest, one in six.
    D.bars.forEach(function (B) { var H = hands(B.SY, o.part); B.bad = H.some(function (h) { return h >= 0 && B.staves[h].r.c > .8; }); });
    // ...and one that came out short, with no other half to it.
    M.forEach(function (p, i) { var len = p.L.reduce(function (a, e) { return a + e.B.len / 6; }, 0); if (i && i < M.length - 1 && len < p.bar - .1) p.L.forEach(function (e) { e.B.bad = true; }); });
    function bad(p) { return p.L.some(function (e) { return e.B.bad; }); }
    // A part that has all of a repeat in it, sung to the same words or to
    // none, is signed as it is on the sheet; another time's own words, or a
    // songbook that has both times written out, and it is written out.
    function signed(p) {
      var E = X.E.filter(function (e) { return e.m >= p.a && e.m <= p.b; }), any = false;
      D.reps.forEach(function (r) {
        var all = X.E.filter(function (e) { return e.r === r && !e.gone; }), i = E.indexOf(all[0]); if (r.verses || i < 0 || E.indexOf(all[all.length - 1]) < 0) return;
        var two = all.filter(function (e) { return e.pass === 2; })[0]; if (!two || p.t1 != null && p.t1 > two.at - .01) return;
        if (all.some(function (e) { return e.B.i === r.a && e.off || r.backs.indexOf(e.B.i) >= 0 && e.off + e.B.len !== e.B.BL; })) return;
        E.splice.apply(E, [i, all.length].concat(D.bars.slice(r.a, r.z + 1).map(function (B) { return { B: B, v: null, r: r, sign: true }; }))); any = true;
      });
      if (!any) return null; var Y = lay(E, !M[p.a].pick), m0 = Y.M[0];
      return Y.M.length > 47 || Y.M.some(function (m) { return m.meter !== m0.meter || m.key !== m0.key; }) ? null : Y;
    }
    // One time signature and one key a part, and no more than it can hold.
    var out = [];
    P.forEach(function (p) {
      var Y = signed(p), F = Y || X, i = Y ? 0 : p.a, end = Y ? Y.M.length - 1 : p.b, z = 0, M = F.M; while (i <= end) {
        var j = i; while (j < end && M[j + 1].meter === M[i].meter && M[j + 1].key === M[i].key && j - i < 47) j++;
        var q = cut(F, i, j, p.v), t0 = M[i].t, nos = M.slice(i, j + 1).map(function (m) { return m.no; }); q.name = p.name + (z ? ' (' + (z + 1) + ')' : ''); q.at = p.at; q.from = Math.min.apply(null, nos); q.to = Math.max.apply(null, nos);
        q.chk = []; for (var c = i; c <= j; c++) if (bad(M[c])) q.chk.push({ t: M[c].t - t0 });
        // the lines of the sheet it was read from, each from where in it, and
        // where on that line its bars are (x, in thousandths across)
        q.lines = []; F.E.forEach(function (e, n) {
          if (e.m < i || e.m > j) return; var g = q.lines[q.lines.length - 1], was = F.E[n - 1], k = e.B.SY.crop || { x0: e.B.SY.x0, w: e.B.SY.x1 - e.B.SY.x0 }, u = ((e.B.b ? e.B.SY.bars[e.B.b - 1].xb : e.B.SY.x0) - k.x0) / k.w * 1000, w = (e.B.SY.bars[e.B.b].x - k.x0) / k.w * 1000;
          if (g && was && was.B.SY === e.B.SY && was.B.i === e.B.i - 1) { if (was.m === e.m) g.x[g.x.length - 1] = w; else { g.x[g.x.length - 1] = u; g.x.push(w); } } else q.lines.push({ t: Math.max(0, e.at - t0), l: e.B.SY.line != null ? e.B.SY.line : D.sys.indexOf(e.B.SY), x: [u, w] });
        });
        out.push(q); z++; i = j + 1;
      }
    });
    // The sheet line by line, to look at beside what was read: every line of
    // it, in the order the pictures were made, another song's included (it is
    // shown with nothing read from it).
    var all = []; (pages || []).forEach(function (p) { if (p) p.systems.forEach(function (SY) { all.push(SY); }); });
    if (!all.length) all = D.sys;
    var lines = all.map(function (SY) {
      var L = E0.filter(function (e) { return e.B.SY === SY; }), c = SY.crop || { x0: SY.x0, w: SY.x1 - SY.x0 };
      if (!L.length) return { page: SY.page, bars: [], other: !!SY.other };
      var a = L[0].m, b = L[L.length - 1].m, q = cut(X0, a, b, 0), t0 = X0.M[a].t; if (a === b && L[0].off) q.pick = 0;
      return { page: SY.page, from: X0.M[a].no, to: X0.M[b].no, p: q, bars: L.map(function (e) { var B = e.B, u = B.b ? SY.bars[B.b - 1].xb : SY.x0, z = SY.bars[B.b].x; return { t: e.at - t0, no: B.no, bad: bad(X0.M[e.m]), a: (u - c.x0) / c.w, b: (z - c.x0) / c.w }; }) };
    });
    return { parts: out, lines: lines, other: all.filter(function (SY) { return SY.other; }).length, pages2: (pages || []).filter(function (p) { return p && p.P && p.P.cut > 0; }).length, doubts: X0.M.filter(bad).length, tune: D.sys.some(function (SY) { return SY.staves.length > 2 && SY.staves.some(function (q) { return q.paired; }); }), sung: V > 1 || X.W[0].length > 0, bars: X0.M.length, key: keyName(home, minor), signs: home, step: step, bpm: bpm, verses: V, meter: X0.M[Math.min(1, X0.M.length - 1)].meter, found: P.filter(function (p) { return p.share; }).length, reps: D.reps.length, go: D.go ? D.go.words : '' };
  }

  // ---------- a desk to work at ----------
  // One scan from its first page to its parts, asked for a step at a time: in
  // a worker, so the page stays alive while it reads, or on the page itself
  // where there is no worker to be had.
  //   page  { gray, w, h, text } -> { lines, crops: [{ g, w, h }], words }
  //   words { page, rows: a list of rows a line }
  //   write { part, key, secs, words, bpm } -> parts()
  function desk() {
    var pages = [], D = null, told = false, want = null;
    return function (q) {
      if (q.act === 'hello') return {};
      if (q.act === 'page') {
        var pg = page(new Uint8Array(q.gray), q.w, q.h, q.text); pages.push(pg); D = null;
        // a page with no lines of music on it: a cover, a page of words
        if (!pg) return { lines: 0, words: true, crops: [] };
        if (q.text && q.text.length) pg.text = q.text;
        return { lines: pg.systems.length, words: !!pg.text, crops: pg.systems.map(function (SY, i) { var c = crop(pg, i); return { g: c.g, w: c.w, h: c.h }; }) };
      }
      if (q.act === 'words') { if (pages[q.page] && !pages[q.page].text) { pages[q.page].read = q.rows; D = null; } return {}; }
      if (q.act === 'write') { var o = q.o || {}; if (!D || want !== (o.title || '')) { want = o.title || ''; songs(pages, want); D = score(pages); told = false; } if (!told) { text(D, pages); told = true; } return parts(D, o, pages); }
      throw new Error('not a step');
    };
  }

  var api = { unmerge: unmerge, spikes: spikes, S: S, gutter: gutter, chinese: chinese, songs: songs, titleOf: titleOf, plan: plan, play: play, repeats: repeats, endings: endings, bare: bare, spot: spot, at: at, room: room, threads: threads, hairs: hairs, graces: graces, smallHead: smallHead, smallStem: smallStem, smallSign: smallSign, UP: UP, DOWN: DOWN, open: open, systems: systems, stems: stems, heads: heads, chords: chords, row: row, clef: clef, signs: signs, timesig: timesig, readSystem: readSystem, read1: read1, raster: raster, like: like, page: page, score: score, solveBar: solveBar, text: text, crop: crop, parts: parts, signsOf: signsOf, desk: desk };
  root.LhcSongsheet = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  // In a worker: { id, act, ... } in, { id, ok } or { id, err } out.
  if (typeof WorkerGlobalScope !== 'undefined' && root instanceof WorkerGlobalScope) {
    var work = desk();
    root.onmessage = function (e) {
      var q = e.data || {}, out;
      try { out = { id: q.id, ok: work(q) }; } catch (err) { root.postMessage({ id: q.id, err: String((err && err.message) || err) }); return; }
      root.postMessage(out, ((out.ok && out.ok.crops) || []).map(function (c) { return c.g.buffer; }));
    };
  }
})(typeof self !== 'undefined' ? self : globalThis);
