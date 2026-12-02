import { CredentialRepository } from "@calcom/features/credentials/repositories/CredentialRepository";
import { prisma } from "@calcom/prisma";
import type { SelectedCalendar } from "@calcom/prisma/client";
import { credentialForCalendarServiceSelect } from "@calcom/prisma/selects/credential";
import type { CredentialForCalendarService, CredentialPayload } from "@calcom/types/Credential";

type Host<TUser extends { id: number; email: string; credentials: CredentialPayload[] }> = {
  user: TUser;
};

export async function getAllDelegationCredentialsForUserIncludeServiceAccountKey(_args: {
  user: { email: string; id: number };
}) {
  return [] as CredentialForCalendarService[];
}

export async function getAllDelegationCredentialsForUser(_args: { user: { email: string; id: number } }) {
  return [] as CredentialForCalendarService[];
}

export async function getAllDelegationCredentialsForUserByAppType(_args: {
  user: { email: string; id: number };
  appType: string;
}) {
  return [] as CredentialForCalendarService[];
}

export async function getAllDelegationCredentialsForUserByAppSlug(_args: {
  user: { email: string; id: number };
  appSlug: string;
}) {
  return [] as CredentialForCalendarService[];
}

export const buildAllCredentials = ({
  existingCredentials,
}: {
  delegationCredentials: CredentialForCalendarService[];
  existingCredentials: CredentialPayload[];
}) => {
  return existingCredentials as CredentialForCalendarService[];
};

export async function enrichUsersWithDelegationCredentials<
  TUser extends { id: number; email: string; credentials: CredentialPayload[] },
>({ users }: { orgId: number | null; users: TUser[] }) {
  return users;
}

export const enrichHostsWithDelegationCredentials = async <
  THost extends Host<TUser>,
  TUser extends { id: number; email: string; credentials: CredentialPayload[] },
>({
  hosts,
}: {
  orgId: number | null;
  hosts: THost[];
}) => {
  return hosts;
};

export const enrichUserWithDelegationCredentialsIncludeServiceAccountKey = async <
  TUser extends { id: number; email: string; credentials: CredentialPayload[] },
>({
  user,
}: {
  user: TUser;
}) => {
  return user;
};

export const enrichUserWithDelegationCredentials = async <
  TUser extends { id: number; email: string; credentials: CredentialPayload[] },
>({
  user,
}: {
  user: TUser;
}) => {
  return user;
};

export async function enrichUserWithDelegationConferencingCredentialsWithoutOrgId<
  TUser extends { id: number; email: string; credentials: CredentialPayload[] },
>({ user }: { user: TUser }) {
  return user;
}

/**
 * A credential may be used for a booking when it belongs to the booking's organizer, or to an owner,
 * user, host or team of the booking's event type. This is the rule EventManager applies before it
 * loads a credential by id (`findCredentialFromDbIfAllowed`).
 */
export async function isCredentialOfBookingOrEventType(
  credential: { userId?: number | null; teamId?: number | null },
  booking: { userId?: number | null; eventTypeId?: number | null }
): Promise<boolean> {
  if (credential.userId && booking.userId && credential.userId === booking.userId) return true;
  if (!booking.eventTypeId || (!credential.userId && !credential.teamId)) return false;
  const eventTypeOfCredentialOwner = await prisma.eventType.findFirst({
    where: {
      id: booking.eventTypeId,
      OR: [
        ...(credential.userId
          ? [
              { userId: credential.userId },
              { users: { some: { id: credential.userId } } },
              { hosts: { some: { userId: credential.userId } } },
            ]
          : []),
        ...(credential.teamId ? [{ teamId: credential.teamId }, { team: { parentId: credential.teamId } }] : []),
      ],
    },
    select: { id: true },
  });
  return !!eventTypeOfCredentialOwner;
}

export async function getDelegationCredentialOrFindRegularCredential<
  TDelegationCredential extends { delegatedToId?: string | null },
>({
  id,
  booking,
}: {
  id: {
    credentialId: number | null | undefined;
    delegationCredentialId: string | null | undefined;
  };
  delegationCredentials: TDelegationCredential[];
  /**
   * The booking the credential is going to be used for. The id comes from a booking reference, i.e.
   * from stored data that names any credential: with this given, a credential that belongs neither
   * to the booking's organizer nor to its event type is not returned.
   */
  booking?: { userId?: number | null; eventTypeId?: number | null };
}) {
  if (!id.credentialId) return null;
  const credential = await CredentialRepository.findCredentialForCalendarServiceById({
    id: id.credentialId,
  });
  if (!credential) return null;
  if (booking && !(await isCredentialOfBookingOrEventType(credential, booking))) {
    return null;
  }
  return credential;
}

export function getDelegationCredentialOrRegularCredential<
  TCredential extends { delegatedToId?: string | null; id: number },
>({
  credentials,
  id,
}: {
  credentials: TCredential[];
  id: { credentialId: number | null | undefined; delegationCredentialId: string | null | undefined };
}) {
  return (
    credentials.find((cred) => {
      if (id.credentialId) {
        return cred.id === id.credentialId;
      }
      return false;
    }) || null
  );
}

export function getFirstDelegationConferencingCredentialAppLocation(_args: {
  credentials: CredentialForCalendarService[];
}) {
  return null;
}

export async function findUniqueDelegationCalendarCredential(_args: {
  userId: number;
  delegationCredentialId: string;
}) {
  return null;
}

export async function getUsersCredentialsIncludeServiceAccountKey(user: { id: number; email: string }) {
  return prisma.credential.findMany({
    where: {
      userId: user.id,
    },
    select: credentialForCalendarServiceSelect,
    orderBy: {
      id: "asc",
    },
  });
}

export async function getCredentialForSelectedCalendar({
  credentialId,
}: Partial<SelectedCalendar>) {
  if (credentialId) {
    const credentialRepository = new CredentialRepository(prisma);
    const credential = await credentialRepository.findByIdWithDelegationCredential(credentialId);
    return credential ?? undefined;
  }
  return undefined;
}
