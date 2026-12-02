import { getUserIdFromNextAuthToken } from "@/modules/auth/strategies/next-auth/next-auth-user-id";
import { isActiveSystemAdmin, isSessionRevoked } from "@/modules/auth/strategies/next-auth/session-validity";
import { NextAuthPassportStrategy } from "@/lib/passport/strategies/types";
import { UsersRepository } from "@/modules/users/users.repository";
import { AuthMethods } from "@/lib/enums/auth-methods";
import { COOKIE_REQUEST_ORIGIN_REJECTED_MESSAGE, isCookieRequestOriginAllowed } from "@/lib/csrf/cookie-request-origin";
import {
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  UnauthorizedException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PassportStrategy } from "@nestjs/passport";
import type { Request } from "express";
import { getToken } from "next-auth/jwt";

@Injectable()
export class NextAuthStrategy extends PassportStrategy(NextAuthPassportStrategy, "next-auth") {
  constructor(
    private readonly userRepository: UsersRepository,
    private readonly config: ConfigService
  ) {
    super();
  }

  // The strategy decides in authenticate(). Passport's separate verify step is not used; the base class
  // only asks for the method to exist.
  validate(): void {}

  async authenticate(req: Request) {
    try {
      const nextAuthSecret = this.config.get("next.authSecret", { infer: true });
      const payload = await getToken({ req, secret: nextAuthSecret });

      if (!payload) {
        throw new UnauthorizedException("NextAuthStrategy - Authentication token is missing or invalid.");
      }

      if (!isCookieRequestOriginAllowed({ method: req.method, headers: req.headers })) {
        throw new ForbiddenException(`NextAuthStrategy - ${COOKIE_REQUEST_ORIGIN_REJECTED_MESSAGE}`);
      }

      const user = await this.userRepository.findByIdWithProfile(getUserIdFromNextAuthToken(payload));
      if (!user) {
        throw new UnauthorizedException(
          "NextAuthStrategy - User associated with the authentication token not found."
        );
      }
      if (user.locked) {
        throw new UnauthorizedException("NextAuthStrategy - This account is locked.");
      }
      // A password reset or change ends the sessions that were open before it, here as in the web app.
      if (isSessionRevoked(payload, user as { sessionsInvalidatedAt?: Date | null })) {
        throw new UnauthorizedException("NextAuthStrategy - This session is no longer valid.");
      }

      (req as Request & { authMethod?: AuthMethods }).authMethod = AuthMethods["NEXT_AUTH"];

      // Administrator rights are the effective ones: without the required password strength and
      // two-factor authentication an administrator is an ordinary user (see isActiveSystemAdmin).
      return this.success({ ...user, isSystemAdmin: isActiveSystemAdmin(user, payload) } as typeof user);
    } catch (error) {
      if (error instanceof Error) return this.error(error);
      return this.error(
        new InternalServerErrorException(
          "NextAuthStrategy - An error occurred while authenticating the request"
        )
      );
    }
  }
}
