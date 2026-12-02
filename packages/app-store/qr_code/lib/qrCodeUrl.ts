/**
 * Address of the image the QR service draws for `data`.
 *
 * `data` is itself an address and may carry a query. It has to be encoded: written into the address as it
 * is, everything after its first `&` is read as a parameter of the QR service and is missing in the code.
 */
export function qrCodeUrl(size: number, data: string): string {
  return `https://api.qrserver.com/v1/create-qr-code/?size=${size}&data=${encodeURIComponent(data)}`;
}
