import { BaseStrategy } from "@/lib/passport/strategies/types";
import { ApiAuthGuardRequest } from "@/modules/auth/strategies/api-auth/api-auth.strategy";
import { UsersService } from "@/modules/users/services/users.service";
import { UsersRepository } from "@/modules/users/users.repository";
import { Injectable } from "@nestjs/common";
import { PassportStrategy } from "@nestjs/passport";

@Injectable()
export class ApiAuthMockStrategy extends PassportStrategy(BaseStrategy, "api-auth") {
  constructor(
    private readonly email: string,
    private readonly usersRepository: UsersRepository,
    private readonly usersService: UsersService
  ) {
    super();
  }

  // The strategy decides in authenticate(). Passport's separate verify step is not used; the base class
  // only asks for the method to exist.
  validate(): void {}

  async authenticate(request: ApiAuthGuardRequest) {
    try {
      const user = await this.usersRepository.findByEmailWithProfile(this.email);
      if (!user) {
        throw new Error("User with the provided ID not found");
      }

      const organizationId = this.usersService.getUserMainOrgId(user) as number;
      request.organizationId = organizationId;

      return this.success(user);
    } catch (error) {
      console.error(error);
      if (error instanceof Error) return this.error(error);
    }
  }
}
