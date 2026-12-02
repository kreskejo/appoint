import { BIO_MAX_LENGTH } from "@calcom/lib/bio";
import { describe, expect, it } from "vitest";
import { ZAddSecondaryEmailInputSchema } from "../../loggedInViewer/addSecondaryEmail.schema";
import { ZUpdateProfileInputSchema } from "./updateProfile.schema";

describe("email normalization", () => {
  it("lowercases the primary email on profile update", () => {
    const result = ZUpdateProfileInputSchema.parse({ email: "John.Doe@Example.COM" });
    expect(result.email).toBe("john.doe@example.com");
  });

  it("leaves email undefined when not provided", () => {
    const result = ZUpdateProfileInputSchema.parse({ name: "John" });
    expect(result.email).toBeUndefined();
  });

  it("lowercases a newly added secondary email", () => {
    const result = ZAddSecondaryEmailInputSchema.parse({ email: "John.Doe@Example.COM" });
    expect(result.email).toBe("john.doe@example.com");
  });
});

describe("bio length", () => {
  it("accepts a bio up to the limit", () => {
    const bio = "a".repeat(BIO_MAX_LENGTH);
    expect(ZUpdateProfileInputSchema.parse({ bio }).bio).toBe(bio);
  });

  it("refuses a bio above the limit (it is converted from markdown on every public page view)", () => {
    const result = ZUpdateProfileInputSchema.safeParse({ bio: "<li><strong>a".repeat(5000) });
    expect(result.success).toBe(false);
    expect(ZUpdateProfileInputSchema.safeParse({ bio: "a".repeat(BIO_MAX_LENGTH + 1) }).success).toBe(false);
  });
});
