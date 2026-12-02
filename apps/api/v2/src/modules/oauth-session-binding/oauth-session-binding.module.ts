import { OAuthSessionBindingService } from "@/modules/oauth-session-binding/oauth-session-binding.service";
import { TokensModule } from "@/modules/tokens/tokens.module";
import { Module } from "@nestjs/common";

@Module({
  imports: [TokensModule],
  providers: [OAuthSessionBindingService],
  exports: [OAuthSessionBindingService],
})
export class OAuthSessionBindingModule {}
