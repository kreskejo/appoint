import { Jimp } from "jimp";

import { assertDecodableImage, MAX_IMAGE_BYTES } from "./imageDimensions";

export async function resizeBase64Image(
  base64OrUrl: string,
  opts?: {
    maxSize?: number;
  }
) {
  if (!base64OrUrl.startsWith("data:")) {
    // might be a `https://` or something
    return base64OrUrl;
  }
  const mimeMatch = base64OrUrl.match(/^data:(\w+\/\w+);/);
  const mimetype = mimeMatch?.[1];
  if (!mimetype) {
    throw new Error(`Could not distinguish mimetype`);
  }
  // Base64 holds three bytes in four characters; refuse before allocating the decoded copy
  if (base64OrUrl.length > Math.ceil((MAX_IMAGE_BYTES * 4) / 3) + 64) {
    throw new Error(`Image is larger than ${MAX_IMAGE_BYTES} bytes`);
  }
  const buffer = Buffer.from(base64OrUrl.replace(/^data:image\/\w+;base64,/, ""), "base64");

  const {
    // 96px is the height of the image on https://cal.com/peer
    maxSize = 96 * 4,
  } = opts ?? {};
  if (mimetype !== "image/png" && mimetype !== "image/jpeg") {
    throw new Error(`Unsupported image type ${mimetype}`);
  }
  // Jimp decodes to RGBA on the main thread whatever size the header claims
  assertDecodableImage(buffer);
  const image = await Jimp.read(buffer);
  const currentSize = Math.max(image.width, image.height);
  if (currentSize > maxSize) {
    image.resize({ h: maxSize });
  }
  const newBuffer = await image.getBuffer(mimetype);

  return `data:${mimetype};base64,${newBuffer.toString("base64")}`;
}
