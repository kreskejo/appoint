/**
 * Stands in for ".prisma/client/default", the place older Prisma versions generated their client to.
 * "@prisma/client" still loads it, and prismock loads "@prisma/client", but Prisma 7 generates the
 * client into packages/prisma/generated and leaves this place empty. prismock only passes `Prisma` on
 * and never reads it: the tests give it the data model themselves.
 */
class PrismaClient {
  constructor() {
    throw new Error("Tests use the client in @calcom/prisma, not the one in @prisma/client.");
  }
}

module.exports = { Prisma: {}, PrismaClient };
