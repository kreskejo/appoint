import { Dub } from "dub-package";

export const dub = new Dub({
  token: process.env.DUB_API_KEY,
});
