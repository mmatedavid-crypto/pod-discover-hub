// Reads real pixel dimensions from the first bytes of an image (JPEG, PNG, GIF, WebP).
// Pure; returns null when the bytes do not hold a decodable header.

export type ImageDims = { width: number; height: number; type: "jpeg" | "png" | "gif" | "webp" };

export function readImageDimensions(b: Uint8Array): ImageDims | null {
  const n = b.length;
  if (n >= 24 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) {
    const be = (o: number) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
    return ok(be(16), be(20), "png");
  }
  if (n >= 10 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) {
    return ok(b[6] | (b[7] << 8), b[8] | (b[9] << 8), "gif");
  }
  if (n >= 30 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) {
    const tag = String.fromCharCode(b[12], b[13], b[14], b[15]);
    if (tag === "VP8X") return ok(1 + (b[24] | (b[25] << 8) | (b[26] << 16)), 1 + (b[27] | (b[28] << 8) | (b[29] << 16)), "webp");
    if (tag === "VP8 ") return ok((b[26] | (b[27] << 8)) & 0x3fff, (b[28] | (b[29] << 8)) & 0x3fff, "webp");
    if (tag === "VP8L") return ok(1 + (((b[22] & 0x3f) << 8) | b[21]), 1 + (((b[24] & 0x0f) << 10) | (b[23] << 2) | ((b[22] & 0xc0) >> 6)), "webp");
    return null;
  }
  if (n >= 4 && b[0] === 0xff && b[1] === 0xd8) {
    let o = 2;
    while (o + 9 < n) {
      if (b[o] !== 0xff) { o++; continue; }
      const m = b[o + 1];
      if (m === 0xff) { o++; continue; }
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { o += 2; continue; }
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
        return ok((b[o + 7] << 8) | b[o + 8], (b[o + 5] << 8) | b[o + 6], "jpeg");
      }
      o += 2 + ((b[o + 2] << 8) | b[o + 3]);
    }
  }
  return null;
}

function ok(width: number, height: number, type: ImageDims["type"]): ImageDims | null {
  return width > 0 && height > 0 ? { width, height, type } : null;
}
