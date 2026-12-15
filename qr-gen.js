/* Pure-JS ISO/IEC 18004 QR Code (Byte Mode, ECC Level L, Versions 1-6) SVG Generator */
(function () {
  const EXP = new Uint8Array(512);
  const LOG = new Uint8Array(256);
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];

  function gfMul(a, b) {
    return a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]];
  }

  function rsGenerator(degree) {
    let poly = [1];
    for (let i = 0; i < degree; i++) {
      const next = new Array(poly.length + 1).fill(0);
      const factor = EXP[i];
      for (let j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], factor);
      }
      poly = next;
    }
    return poly;
  }

  function rsRemainder(data, ecCount) {
    const gen = rsGenerator(ecCount);
    const rem = data.concat(new Array(ecCount).fill(0));
    for (let i = 0; i < data.length; i++) {
      const coef = rem[i];
      if (coef !== 0) {
        for (let j = 1; j < gen.length; j++) {
          rem[i + j] ^= gfMul(gen[j], coef);
        }
      }
    }
    return rem.slice(data.length);
  }

  const SPECS = {
    1: [26, 7, 1, []],
    2: [44, 10, 1, [6, 18]],
    3: [70, 15, 1, [6, 22]],
    4: [100, 20, 1, [6, 26]],
    5: [134, 26, 1, [6, 30]],
    6: [172, 18, 2, [6, 34]],
  };

  function chooseVersion(len) {
    for (let v = 1; v <= 6; v++) {
      const [totalCw, ecPerBlk, numBlk] = SPECS[v];
      const dataCw = totalCw - ecPerBlk * numBlk;
      if (4 + 8 + len * 8 <= dataCw * 8) return v;
    }
    throw new Error("URL ยาวเกินไป (สูงสุด 134 ตัวอักษร)");
  }

  function encodeData(bytes, version) {
    const [totalCw, ecPerBlk, numBlk] = SPECS[version];
    const dataCw = totalCw - ecPerBlk * numBlk;
    const bits = [];
    const addBits = (val, len) => {
      for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
    };
    addBits(0b0100, 4);
    addBits(bytes.length, 8);
    for (const b of bytes) addBits(b, 8);
    const maxBits = dataCw * 8;
    addBits(0, Math.min(4, maxBits - bits.length));
    while (bits.length % 8 !== 0) bits.push(0);

    const codewords = [];
    for (let i = 0; i < bits.length; i += 8) {
      let byte = 0;
      for (let j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j];
      codewords.push(byte);
    }
    const pad = [0xec, 0x11];
    let pIdx = 0;
    while (codewords.length < dataCw) codewords.push(pad[pIdx++ % 2]);

    const blkSize = Math.floor(dataCw / numBlk);
    const dataBlocks = [];
    const ecBlocks = [];
    for (let i = 0; i < numBlk; i++) {
      const blk = codewords.slice(i * blkSize, (i + 1) * blkSize);
      dataBlocks.push(blk);
      ecBlocks.push(rsRemainder(blk, ecPerBlk));
    }
    const res = [];
    for (let i = 0; i < blkSize; i++) for (const b of dataBlocks) res.push(b[i]);
    for (let i = 0; i < ecPerBlk; i++) for (const b of ecBlocks) res.push(b[i]);
    return res;
  }

  function formatBits(mask) {
    const data = (0b01 << 3) | mask;
    let rem = data << 10;
    const gen = 0b10100110111;
    for (let i = 14; i >= 10; i--) {
      if (rem & (1 << i)) rem ^= gen << (i - 10);
    }
    return ((data << 10) | rem) ^ 0b101010000010010;
  }

  function buildMatrix(text) {
    const bytes = Array.from(new TextEncoder().encode(text));
    const version = chooseVersion(bytes.length);
    const size = 17 + 4 * version;
    const codewords = encodeData(bytes, version);

    const mat = Array.from({ length: size }, () => new Uint8Array(size));
    const reserved = Array.from({ length: size }, () => new Uint8Array(size));

    const setMod = (r, c, val, func = true) => {
      if (r >= 0 && r < size && c >= 0 && c < size) {
        mat[r][c] = val;
        if (func) reserved[r][c] = 1;
      }
    };

    const placeFinder = (r0, c0) => {
      for (let dr = -1; dr <= 7; dr++) {
        for (let dc = -1; dc <= 7; dc++) {
          const r = r0 + dr, c = c0 + dc;
          if (r >= 0 && r < size && c >= 0 && c < size) {
            const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
            const onBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
            const inCenter = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
            setMod(r, c, inOuter && (onBorder || inCenter) ? 1 : 0, true);
          }
        }
      }
    };

    placeFinder(0, 0);
    placeFinder(0, size - 7);
    placeFinder(size - 7, 0);

    for (let i = 8; i < size - 8; i++) {
      const v = i % 2 === 0 ? 1 : 0;
      setMod(6, i, v, true);
      setMod(i, 6, v, true);
    }

    const align = SPECS[version][3];
    for (const r0 of align) {
      for (const c0 of align) {
        if (reserved[r0][c0]) continue;
        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            setMod(r0 + dr, c0 + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1 ? 1 : 0, true);
          }
        }
      }
    }

    setMod(4 * version + 9, 8, 1, true);
    for (let i = 0; i < 9; i++) {
      if (i !== 6) {
        reserved[8][i] = 1;
        reserved[i][8] = 1;
      }
    }
    for (let i = 0; i < 8; i++) {
      reserved[8][size - 1 - i] = 1;
      reserved[size - 1 - i][8] = 1;
    }

    const dataBits = [];
    for (const cw of codewords) {
      for (let i = 7; i >= 0; i--) dataBits.push((cw >> i) & 1);
    }

    let bitIdx = 0;
    let up = true;
    let col = size - 1;
    while (col > 0) {
      if (col === 6) col--;
      for (let step = 0; step < size; step++) {
        const r = up ? size - 1 - step : step;
        for (const dc of [0, -1]) {
          const c = col + dc;
          if (!reserved[r][c]) {
            mat[r][c] = bitIdx < dataBits.length ? dataBits[bitIdx++] : 0;
          }
        }
      }
      up = !up;
      col -= 2;
    }

    const maskFns = [
      (r, c) => (r + c) % 2 === 0,
      (r, c) => r % 2 === 0,
      (r, c) => c % 3 === 0,
      (r, c) => (r + c) % 3 === 0,
      (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
      (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
      (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
      (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
    ];

    let bestMat = null;
    let bestPen = 1e9;

    for (let m = 0; m < 8; m++) {
      const cand = mat.map((row) => Uint8Array.from(row));
      const fn = maskFns[m];
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          if (!reserved[r][c] && fn(r, c)) cand[r][c] ^= 1;
        }
      }

      const fb = formatBits(m);
      for (let i = 0; i < 6; i++) cand[8][i] = (fb >> (14 - i)) & 1;
      cand[8][7] = (fb >> 8) & 1;
      cand[8][8] = (fb >> 7) & 1;
      cand[7][8] = (fb >> 6) & 1;
      for (let i = 0; i < 6; i++) cand[5 - i][8] = (fb >> (5 - i)) & 1;
      for (let i = 0; i < 8; i++) cand[8][size - 1 - i] = (fb >> i) & 1;
      for (let i = 0; i < 7; i++) cand[size - 1 - i][8] = (fb >> (14 - i)) & 1;

      let pen = 0;
      for (let r = 0; r < size; r++) {
        let run = 1;
        for (let c = 1; c < size; c++) {
          if (cand[r][c] === cand[r][c - 1]) {
            run++;
            if (run === 5) pen += 3;
            else if (run > 5) pen += 1;
          } else run = 1;
        }
      }
      for (let c = 0; c < size; c++) {
        let run = 1;
        for (let r = 1; r < size; r++) {
          if (cand[r][c] === cand[r - 1][c]) {
            run++;
            if (run === 5) pen += 3;
            else if (run > 5) pen += 1;
          } else run = 1;
        }
      }
      for (let r = 0; r < size - 1; r++) {
        for (let c = 0; c < size - 1; c++) {
          const s = cand[r][c] + cand[r][c + 1] + cand[r + 1][c] + cand[r + 1][c + 1];
          if (s === 0 || s === 4) pen += 3;
        }
      }
      if (pen < bestPen) {
        bestPen = pen;
        bestMat = cand;
      }
    }
    return bestMat;
  }

  window.generateQRSvg = function (text, moduleSize = 7, border = 3) {
    const mat = buildMatrix(text);
    const n = mat.length;
    const total = (n + border * 2) * moduleSize;
    let rects = "";
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (mat[r][c]) {
          rects += `<rect x="${(c + border) * moduleSize}" y="${(r + border) * moduleSize}" width="${moduleSize}" height="${moduleSize}"/>`;
        }
      }
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${total}" height="${total}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#ffffff"/><g fill="#111111">${rects}</g></svg>`;
  };
})();
