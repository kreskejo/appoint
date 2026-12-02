import { ApiProperty } from "@nestjs/swagger";
import { IsEmail, IsString, Length } from "class-validator";

export class AddVerifiedEmailInput {
  @ApiProperty({ example: "user@example.com" })
  @IsEmail()
  email!: string;

  @ApiProperty({ example: "123456", description: "The verification code that was sent to this address." })
  @IsString()
  @Length(1, 12)
  code!: string;
}
