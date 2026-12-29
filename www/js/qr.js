/* ===================== OFFLINE QR ENCODER (ISO/IEC 18004 EC-L, V1-V4) ===================== */
const MiniQR = (() => {
  const EXP = new Uint8Array(512);
  const LOG = new Uint8Array(256);
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 256) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];

  const gfMul = (a, b) => (a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]]);

  const rsGen = (deg) => {
    let p = [1];
    for (let i = 0; i < deg; i++) {
      const q = [1, EXP[i]];
      const r = new Array(p.length + 1).fill(0);
      for (let a = 0; a < p.length; a++) {
        for (let b = 0; b < q.length; b++) {
          r[a + b] ^= gfMul(p[a], q[b]);
        }
      }
      p = r;
    }
    return p;
  };

  const rsEncode = (data, ecLen) => {
    const gen = rsGen(ecLen);
    const out = new Uint8Array(data.length + ecLen);
    out.set(data);
    for (let i = 0; i < data.length; i++) {
      const f = out[i];
      if (f !== 0) {
        for (let j = 0; j < gen.length; j++) {
          out[i + j] ^= gfMul(gen[j], f);
        }
      }
    }
    return out.slice(data.length);
  };

  // [size, dataCodewords, ecCodewords, alignmentCenters]
  const SPECS = [
    null,
    [21, 19, 7, []],
    [25, 34, 10, [6, 18]],
    [29, 55, 15, [6, 22]],
    [33, 80, 20, [6, 26]]
  ];

  // ISO/IEC 18004 EC-L (01) + Mask 0 (000) format info with BCH(15,5) & XOR mask 0x5412
  const FORMAT_EC_L_MASK_0 = 0x77c4;

  function encode(text) {
    const rawBytes = new TextEncoder().encode(String(text || ""));
    let ver = 1;
    while (ver <= 4 && rawBytes.length + 2 > SPECS[ver][1]) ver++;
    if (ver > 4) ver = 4;

    const [size, dataCap, ecLen, align] = SPECS[ver];
    const maxBytes = dataCap - 2; // 4-bit mode + 8-bit length + 4-bit terminator = 16 bits
    const bytes = rawBytes.length > maxBytes ? rawBytes.slice(0, maxBytes) : rawBytes;

    const bits = [];
    const pushBits = (val, len) => {
      for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
    };
    pushBits(0b0100, 4); // Byte mode
    pushBits(bytes.length, 8);
    for (const b of bytes) pushBits(b, 8);
    pushBits(0, Math.min(4, dataCap * 8 - bits.length));
    while (bits.length % 8 !== 0) bits.push(0);

    const pad = [0xec, 0x11];
    let pi = 0;
    while (bits.length < dataCap * 8) pushBits(pad[pi++ % 2], 8);

    const data = new Uint8Array(dataCap);
    for (let i = 0; i < dataCap; i++) {
      let v = 0;
      for (let b = 0; b < 8; b++) v = (v << 1) | bits[i * 8 + b];
      data[i] = v;
    }

    const ec = rsEncode(data, ecLen);
    const cw = new Uint8Array(dataCap + ecLen);
    cw.set(data);
    cw.set(ec, dataCap);

    const mat = Array.from({ length: size }, () => new Int8Array(size));
    const fn = Array.from({ length: size }, () => new Uint8Array(size));
    const setM = (r, c, d, isF = true) => {
      if (r < 0 || c < 0 || r >= size || c >= size) return;
      mat[r][c] = d ? 1 : -1;
      if (isF) fn[r][c] = 1;
    };

    const finder = (r0, c0) => {
      for (let r = -1; r <= 7; r++) {
        for (let c = -1; c <= 7; c++) {
          const inside = r >= 0 && r <= 6 && c >= 0 && c <= 6;
          const dark = inside && (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4));
          setM(r0 + r, c0 + c, dark);
        }
      }
    };
    finder(0, 0);
    finder(0, size - 7);
    finder(size - 7, 0);

    for (let i = 8; i < size - 8; i++) {
      setM(6, i, i % 2 === 0);
      setM(i, 6, i % 2 === 0);
    }

    if (align.length) {
      const a0 = align[1];
      for (let r = -2; r <= 2; r++) {
        for (let c = -2; c <= 2; c++) {
          setM(a0 + r, a0 + c, Math.max(Math.abs(r), Math.abs(c)) !== 1);
        }
      }
    }

    // Reserve format information areas
    for (let i = 0; i < 9; i++) {
      fn[8][i] = 1;
      fn[i][8] = 1;
    }
    for (let i = size - 8; i < size; i++) {
      fn[8][i] = 1;
      fn[i][8] = 1;
    }
    // Always-dark module at (4*ver + 9, 8) == (size - 8, 8)
    setM(size - 8, 8, true);

    // Zig-zag data placement with Mask 0: (r + c) % 2 === 0
    let bi = 0;
    const tb = cw.length * 8;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      const up = ((size - 1 - right) >> 1) % 2 === 0;
      for (let v = 0; v < size; v++) {
        const r = up ? size - 1 - v : v;
        for (let j = 0; j < 2; j++) {
          const c = right - j;
          if (fn[r][c]) continue;
          const bit = bi < tb ? ((cw[bi >> 3] >> (7 - (bi & 7))) & 1) : 0;
          bi++;
          setM(r, c, (bit ^ (((r + c) % 2 === 0) ? 1 : 0)) === 1, false);
        }
      }
    }

    // Format Information Copy 1 (top-left finder perimeter)
    const fmt = FORMAT_EC_L_MASK_0;
    for (let i = 0; i <= 5; i++) setM(8, i, (fmt >> (14 - i)) & 1);
    setM(8, 7, (fmt >> 8) & 1);
    setM(8, 8, (fmt >> 7) & 1);
    setM(7, 8, (fmt >> 6) & 1);
    for (let i = 0; i < 6; i++) setM(5 - i, 8, (fmt >> (5 - i)) & 1);

    // Format Information Copy 2 (ISO 18004: bottom-left col 8 bits 14..8, top-right row 8 bits 7..0)
    for (let i = 0; i < 7; i++) setM(size - 1 - i, 8, (fmt >> (14 - i)) & 1);
    setM(size - 8, 8, true); // Explicitly preserve dark module
    for (let i = 0; i < 8; i++) setM(8, size - 8 + i, (fmt >> (7 - i)) & 1);

    return mat;
  }

  function render(canvas, text) {
    if (!canvas) return;
    const mat = encode(text);
    const n = mat.length;
    const quiet = 4; // ISO 18004 mandatory >= 4-module quiet zone
    const totalModules = n + quiet * 2;
    const target = Math.max(canvas.width || 220, 220);
    const cell = Math.max(1, Math.floor(target / totalModules));
    const pxSize = cell * totalModules;

    canvas.width = pxSize;
    canvas.height = pxSize;
    const c = canvas.getContext("2d");
    c.imageSmoothingEnabled = false;
    c.fillStyle = "#FFFFFF";
    c.fillRect(0, 0, pxSize, pxSize);
    c.fillStyle = "#0F172A";
    for (let r = 0; r < n; r++) {
      for (let col = 0; col < n; col++) {
        if (mat[r][col] === 1) {
          c.fillRect((quiet + col) * cell, (quiet + r) * cell, cell, cell);
        }
      }
    }
  }

  return { encode, render, FORMAT_EC_L_MASK_0 };
})();
