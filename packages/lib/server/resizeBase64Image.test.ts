import { deflateSync } from "node:zlib";

import { Jimp } from "jimp";
import { describe, expect, it } from "vitest";

import { MAX_IMAGE_BYTES, readImageDimensions } from "./imageDimensions";
import { resizeBase64Image } from "./resizeBase64Image";

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (data: Buffer) => {
  let c = 0xffffffff;
  for (const byte of data) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type: string, data: Buffer) => {
  const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
  const out = Buffer.alloc(8 + data.length + 4);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), 8 + data.length);
  return out;
};

/** A valid 8-bit greyscale PNG of zeros: a few hundred KB of file for hundreds of MB of bitmap. */
const greyPng = (width: number, height: number) => {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(Buffer.alloc((width + 1) * height))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
};
const dataUrl = (mime: string, buffer: Buffer) => `data:${mime};base64,${buffer.toString("base64")}`;

describe("resizeBase64Image", () => {
  it("resizes an ordinary PNG and JPEG upload", async () => {
    for (const mime of ["image/png", "image/jpeg"] as const) {
      const source = await new Jimp({ width: 800, height: 800, color: 0x336699ff }).getBuffer(mime);
      expect(readImageDimensions(source)).toEqual({ width: 800, height: 800 });
      const resized = await resizeBase64Image(dataUrl(mime, source));
      const out = Buffer.from(resized.split(",")[1], "base64");
      expect(readImageDimensions(out)).toEqual({ width: 384, height: 384 });
    }
  });

  it("refuses a pixel bomb by its header, without decoding it", async () => {
    const bomb = greyPng(12000, 12000);
    expect(bomb.length).toBeLessThan(200_000);
    const startedAt = Date.now();
    await expect(resizeBase64Image(dataUrl("image/png", bomb))).rejects.toThrow(/exceed the limit/);
    expect(Date.now() - startedAt).toBeLessThan(1000);
  });

  it("refuses data whose dimensions cannot be read and oversized uploads", async () => {
    await expect(resizeBase64Image(dataUrl("image/png", Buffer.from("not an image")))).rejects.toThrow(
      /dimensions/
    );
    await expect(
      resizeBase64Image(`data:image/png;base64,${"A".repeat(Math.ceil((MAX_IMAGE_BYTES * 4) / 3) + 100)}`)
    ).rejects.toThrow(/larger than/);
  });

  it("returns non-data URLs untouched", async () => {
    expect(await resizeBase64Image("https://example.com/a.png")).toBe("https://example.com/a.png");
  });
});
