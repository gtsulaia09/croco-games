import { describe, expect, it } from "vitest";
import { addEccAndInterleave, alignmentPositions, encodeQr, formatBits, gfMul, rawDataModules, rsDivisor, rsRemainder, versionBits } from "./qr";

/** Reads a symbol back: format info, unmask, zig-zag order, de-interleave, check RS, parse bytes. */
function decode(qr: ReturnType<typeof encodeQr>): string {
  const { size, version: ver, modules } = qr;
  const isFn = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const mark = (x: number, y: number) => x >= 0 && y >= 0 && x < size && y < size && (isFn[y]![x] = true);
  for (let i = 0; i < size; i++) {
    mark(6, i);
    mark(i, 6);
  }
  for (const [cx, cy] of [
    [3, 3],
    [size - 4, 3],
    [3, size - 4],
  ] as const)
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) mark(cx + dx, cy + dy);
  const al = alignmentPositions(ver);
  al.forEach((a, i) =>
    al.forEach((b, j) => {
      if ((i === 0 && j === 0) || (i === 0 && j === al.length - 1) || (i === al.length - 1 && j === 0)) return;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) mark(a + dx, b + dy);
    }),
  );
  for (let i = 0; i < 9; i++) {
    mark(8, i);
    mark(i, 8);
  }
  for (let i = 0; i < 8; i++) {
    mark(size - 1 - i, 8);
    mark(8, size - 1 - i);
  }
  if (ver >= 7) for (let i = 0; i < 18; i++) {
    mark(size - 11 + (i % 3), Math.floor(i / 3));
    mark(Math.floor(i / 3), size - 11 + (i % 3));
  }
  // Format bits from the copy around the top-left finder.
  let f = 0;
  for (let i = 0; i <= 5; i++) f |= (modules[i]![8] ? 1 : 0) << i;
  f |= (modules[7]![8] ? 1 : 0) << 6;
  f |= (modules[8]![8] ? 1 : 0) << 7;
  f |= (modules[8]![7] ? 1 : 0) << 8;
  for (let i = 9; i < 15; i++) f |= (modules[8]![14 - i] ? 1 : 0) << i;
  const mask = [...Array(8).keys()].find((m) => formatBits(m) === f);
  expect(mask, "format bits must decode").not.toBeUndefined();
  const masks = [
    (x: number, y: number) => (x + y) % 2 === 0,
    (_x: number, y: number) => y % 2 === 0,
    (x: number) => x % 3 === 0,
    (x: number, y: number) => (x + y) % 3 === 0,
    (x: number, y: number) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
    (x: number, y: number) => ((x * y) % 2) + ((x * y) % 3) === 0,
    (x: number, y: number) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
    (x: number, y: number) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
  ];
  const bits: number[] = [];
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++)
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const y = ((right + 1) & 2) === 0 ? size - 1 - vert : vert;
        if (!isFn[y]![x]) bits.push(modules[y]![x] !== masks[mask!]!(x, y) ? 1 : 0);
      }
  }
  const total = Math.floor(rawDataModules(ver) / 8);
  const codewords: number[] = [];
  for (let i = 0; i < total; i++) codewords.push(bits.slice(i * 8, i * 8 + 8).reduce((a, b) => (a << 1) | b, 0));
  // Rebuild the data stream: encoding the decoded data codewords again must give the same symbol data.
  const eccPerBlock = [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26][ver]!;
  const numBlocks = [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5][ver]!;
  const shortLen = Math.floor(total / numBlocks);
  const numShort = numBlocks - (total % numBlocks);
  const blocks: number[][] = Array.from({ length: numBlocks }, () => []);
  let k = 0;
  for (let i = 0; i < shortLen + 1; i++)
    for (let j = 0; j < numBlocks; j++) {
      if (i === shortLen - eccPerBlock && j < numShort) continue; // short blocks have one data codeword less
      blocks[j]!.push(codewords[k++]!);
    }
  const data: number[] = [];
  for (const block of blocks) {
    const dataLen = block.length - eccPerBlock;
    // Each block must be a valid RS codeword: remainder of data equals the stored ECC.
    expect(rsRemainder(block.slice(0, dataLen), rsDivisor(eccPerBlock))).toEqual(block.slice(dataLen));
    data.push(...block.slice(0, dataLen));
  }
  const stream = data.flatMap((b) => [7, 6, 5, 4, 3, 2, 1, 0].map((i) => (b >>> i) & 1));
  const read = (from: number, len: number) => stream.slice(from, from + len).reduce((a, b) => (a << 1) | b, 0);
  expect(read(0, 4)).toBe(0b0100);
  const countBits = ver <= 9 ? 8 : 16;
  const len = read(4, countBits);
  const bytes = Array.from({ length: len }, (_, i) => read(4 + countBits + i * 8, 8));
  return new TextDecoder().decode(new Uint8Array(bytes));
}

describe("QR code generator", () => {
  it("computes Reed–Solomon codewords like the standard's HELLO WORLD 1-M example", () => {
    const data = [32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17];
    expect(rsRemainder(data, rsDivisor(10))).toEqual([196, 35, 39, 119, 235, 215, 231, 226, 93, 23]);
    expect(gfMul(0x80, 2)).toBe(0x1d);
  });

  it("produces the published format and version information", () => {
    // Level M: mask 0 → 101010000010010, mask 5 → 100000011001110, mask 7 → 100101010100000.
    expect(formatBits(0)).toBe(0b101010000010010);
    expect(formatBits(5)).toBe(0b100000011001110);
    expect(formatBits(7)).toBe(0b100101010100000);
    // Version 7 → 000111110010010100, version 10 → 001010010011010011.
    expect(versionBits(7)).toBe(0b000111110010010100);
    expect(versionBits(10)).toBe(0b001010010011010011);
  });

  it("places alignment patterns at the standard positions", () => {
    expect(alignmentPositions(1)).toEqual([]);
    expect(alignmentPositions(2)).toEqual([6, 18]);
    expect(alignmentPositions(6)).toEqual([6, 34]);
    expect(alignmentPositions(7)).toEqual([6, 22, 38]);
    expect(alignmentPositions(8)).toEqual([6, 24, 42]);
    expect(alignmentPositions(10)).toEqual([6, 28, 50]);
  });

  it("interleaves blocks of different lengths", () => {
    const ver = 5; // 2 blocks of 43 data codewords at level M
    const out = addEccAndInterleave(Array.from({ length: 86 }, (_, i) => i), ver);
    expect(out).toHaveLength(Math.floor(rawDataModules(ver) / 8));
    expect(out.slice(0, 4)).toEqual([0, 43, 1, 44]);
  });

  it("round-trips a real authenticator link and short texts", () => {
    const uri = "otpauth://totp/Corpo%20Games:test1?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&issuer=Corpo%20Games&algorithm=SHA1&digits=6&period=30";
    for (const text of [uri, "HELLO WORLD", "ქართული"]) {
      const qr = encodeQr(text);
      expect(qr.size).toBe(qr.version * 4 + 17);
      expect(decode(qr)).toBe(text);
    }
    expect(encodeQr(uri).version).toBeGreaterThanOrEqual(7); // exercises the version-information path
  });
});
