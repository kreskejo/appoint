import { randomUUID as uuidv4 } from "node:crypto";

export function randomString(length?: number) {
  const string = uuidv4().replace(/-/g, "");
  return length ? string.substring(0, length) : string;
}
