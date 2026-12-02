import { UnauthorizedException } from "@nestjs/common";
import { getUserIdFromNextAuthToken } from "@/modules/auth/strategies/next-auth/next-auth-user-id";

describe("getUserIdFromNextAuthToken", () => {
  it("takes the user from sub, whatever e-mail the token carries", () => {
    const token = { sub: "5", email: "victim@example.com" };
    expect(getUserIdFromNextAuthToken(token)).toBe(5);
  });

  it("refuses a token without a usable sub", () => {
    for (const token of [
      null,
      undefined,
      {},
      { sub: "" },
      { sub: "abc" },
      { sub: "0" },
      { sub: "-3" },
      { sub: "1.5" },
    ]) {
      expect(() => getUserIdFromNextAuthToken(token as never)).toThrow(UnauthorizedException);
    }
  });
});
