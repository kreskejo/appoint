import type { GetServerSidePropsContext } from "next";

import { findValidPasswordResetRequest } from "@calcom/features/auth/lib/passwordResetRequest";
import prisma from "@calcom/prisma";

export async function getServerSideProps(context: GetServerSidePropsContext) {
  const id = context.params?.id as string;

  // `id` is the random token of the link, not the row id. Only its hash is stored.
  let resetPasswordRequest = await findValidPasswordResetRequest(id);
  try {
    resetPasswordRequest &&
      (await prisma.user.findUniqueOrThrow({ where: { email: resetPasswordRequest.email } }));
  } catch (e) {
    resetPasswordRequest = null;
  }

  return {
    props: {
      isRequestExpired: !resetPasswordRequest,
      requestId: id,
    },
  };
}
