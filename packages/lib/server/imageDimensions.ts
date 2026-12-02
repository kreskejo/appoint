/** Largest image the server decodes: 4096 x 4096. Uploads from the web client are cropped to 512 px. */
export const MAX_IMAGE_PIXELS = 4096 * 4096;
export const MAX_IMAGE_SIDE = 16384;
/** Largest encoded image the server decodes. */
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/**
 * Reads width and height from the header of a PNG or JPEG without decoding the image. Returns null when the
 * data is neither, or the header is incomplete.
 */
export function readImageDimensions(buffer: Uint8Array): { width: number; height: number } | null {
  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);

  if (buffer.length >= 24 && PNG_SIGNATURE.every((byte, i) => buffer[i] === byte)) {
    // The first chunk of a PNG is IHDR: length(4) "IHDR"(4) width(4) height(4)
    if (view.getUint32(12) !== 0x49484452) return null;
    return { width: view.getUint32(16), height: view.getUint32(20) };
  }

  if (buffer.length >= 4 && buffer[0] === 0xff && buffer[1] === 0xd8) {
    let offset = 2;
    while (offset + 4 <= buffer.length) {
      if (buffer[offset] !== 0xff) return null;
      const marker = buffer[offset + 1];
      // Fill bytes before a marker
      if (marker === 0xff) {
        offset += 1;
        continue;
      }
      // Markers without a length field
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
        offset += 2;
        continue;
      }
      // Start of scan / end of image: no frame header came before the image data
      if (marker === 0xda || marker === 0xd9) return null;

      const isStartOfFrame =
        marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
      if (isStartOfFrame) {
        if (offset + 9 > buffer.length) return null;
        return { height: view.getUint16(offset + 5), width: view.getUint16(offset + 7) };
      }

      const segmentLength = view.getUint16(offset + 2);
      if (segmentLength < 2) return null;
      offset += 2 + segmentLength;
    }
  }

  return null;
}

/**
 * Throws unless the data is a PNG or JPEG whose header declares dimensions the server is willing to decode.
 * Decoders allocate width x height x 4 bytes before anything else is looked at, so this has to come first.
 */
export function assertDecodableImage(buffer: Uint8Array): { width: number; height: number } {
  if (buffer.length > MAX_IMAGE_BYTES) {
    throw new Error(`Image is larger than ${MAX_IMAGE_BYTES} bytes`);
  }
  const dimensions = readImageDimensions(buffer);
  if (!dimensions) {
    throw new Error("Could not read the image dimensions");
  }
  const { width, height } = dimensions;
  if (
    width < 1 ||
    height < 1 ||
    width > MAX_IMAGE_SIDE ||
    height > MAX_IMAGE_SIDE ||
    width * height > MAX_IMAGE_PIXELS
  ) {
    throw new Error(`Image dimensions ${width}x${height} exceed the limit of ${MAX_IMAGE_PIXELS} pixels`);
  }
  return dimensions;
}
