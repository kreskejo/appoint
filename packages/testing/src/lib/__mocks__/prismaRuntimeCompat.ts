import Module from "node:module";
import path from "node:path";

/**
 * prismock, the in-memory database of the tests, was written for older Prisma versions and requires
 * two modules that Prisma 7 no longer has. This module has to be imported before prismock.
 *
 * - "@prisma/client/runtime/library": the classes prismock takes from it (Decimal,
 *   PrismaClientKnownRequestError) are exported by "@prisma/client/runtime/client".
 * - ".prisma/client/default", through "@prisma/client": nothing generates it any more, so a fresh
 *   install does not have it. A stub takes its place.
 */
type Resolver = (request: string, ...rest: unknown[]) => string;
const moduleWithResolver = Module as unknown as { _resolveFilename: Resolver };
const resolveFilename = moduleWithResolver._resolveFilename;
const clientStub = path.join(import.meta.dirname, "prismaClientStub.cjs");

const replacements: Record<string, string> = {
  "@prisma/client/runtime/library": "@prisma/client/runtime/client",
  ".prisma/client/default": clientStub,
};

moduleWithResolver._resolveFilename = function (this: unknown, request: string, ...rest: unknown[]) {
  return resolveFilename.call(this, replacements[request] ?? request, ...rest);
};
