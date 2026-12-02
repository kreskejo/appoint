import { createTranslator } from "short-uuid";
import { v4 as uuidv4 } from "uuid";

/**
 * Link of a private (hashed) booking page. The link is the only secret of that page, so it is random
 * (uuid v4: 122 bits from the platform CSPRNG, in the browser and on the server). It used to be derived
 * from the owner's id and the current millisecond, which could be enumerated.
 *
 * @param _id unused, kept so that callers do not have to change
 */
export const generateHashedLink = (_id?: number | string) => {
  const translator = createTranslator();
  return translator.fromUUID(uuidv4());
};
