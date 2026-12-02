import { describe, expect, it } from "vitest";
import { qrCodeUrl } from "./qrCodeUrl";

const dataOf = (url: string) => new URL(url).searchParams.get("data");

describe("qrCodeUrl", () => {
  it("keeps a booking address without a query as it is", () => {
    const booking = "https://appoint.example.org/jane/30min";
    expect(dataOf(qrCodeUrl(256, booking))).toBe(booking);
  });

  it("keeps every parameter of the booking address", () => {
    const booking = "https://appoint.example.org/jane/30min?name=Jane Doe&email=jane@example.org&notes=a+b";
    expect(dataOf(qrCodeUrl(128, booking))).toBe(booking);
  });

  // What the component did before: the second parameter ended up as a parameter of the QR service.
  it("differs from pasting the address in unencoded", () => {
    const booking = "https://appoint.example.org/jane/30min?name=Jane&email=jane@example.org";
    const unencoded = `https://api.qrserver.com/v1/create-qr-code/?size=64&data=${booking}`;
    expect(dataOf(unencoded)).toBe("https://appoint.example.org/jane/30min?name=Jane");
    expect(dataOf(qrCodeUrl(64, booking))).toBe(booking);
  });

  it("passes the size on and does not let the data change it", () => {
    const url = new URL(qrCodeUrl(64, "https://appoint.example.org/jane?size=9999"));
    expect(url.searchParams.getAll("size")).toEqual(["64"]);
  });
});
