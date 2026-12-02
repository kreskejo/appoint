import type { PrismaClient } from "@calcom/prisma";

type EmailProof = { emailVerified?: Date | null; isPlatformManaged?: boolean | null };

/**
 * An account's e-mail address counts as its own once it is verified (verification link, password reset
 * by mail, identity provider, invitation) or when the platform assigned it (managed users).
 *
 * A plain sign-up only CLAIMS an address: anyone can register the address of a person who booked as a
 * guest. Whatever is granted because "the attendee e-mail equals the user's e-mail" (seeing a booking,
 * adding or removing guests) must therefore ask for a proven address.
 */
export function isEmailProven(user: EmailProof | null | undefined): boolean {
  return !!user && (!!user.emailVerified || user.isPlatformManaged === true);
}

export async function hasProvenEmail(prisma: PrismaClient, userId: number): Promise<boolean> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { emailVerified: true, isPlatformManaged: true },
  });
  return isEmailProven(user);
}
