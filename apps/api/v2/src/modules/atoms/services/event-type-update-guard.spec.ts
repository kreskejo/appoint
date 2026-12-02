import { BadRequestException, ForbiddenException } from "@nestjs/common";

import { sanitizeAtomEventTypeUpdate } from "./event-type-update-guard";

describe("sanitizeAtomEventTypeUpdate", () => {
  const personal = { callerId: 6, assignableUserIds: null };
  const team = { callerId: 6, assignableUserIds: new Set([6, 8, 9]) };

  it("drops the fields that say whom the event type belongs to", () => {
    const body = {
      title: "t",
      teamId: 5,
      parentId: 3,
      profileId: 1,
      userId: 4,
      createdAt: "x",
      updatedAt: "y",
    };
    expect(sanitizeAtomEventTypeUpdate(body, personal)).toEqual({ title: "t" });
  });

  it("refuses another user as host of a personal event type", () => {
    expect(() => sanitizeAtomEventTypeUpdate({ users: [4] }, personal)).toThrow(ForbiddenException);
    expect(() => sanitizeAtomEventTypeUpdate({ users: [6, 4] }, personal)).toThrow(ForbiddenException);
    expect(sanitizeAtomEventTypeUpdate({ users: [6] }, personal)).toEqual({ users: [6] });
  });

  it("refuses hosts and children on a personal event type", () => {
    expect(() => sanitizeAtomEventTypeUpdate({ hosts: [{ userId: 9, isFixed: true }] }, personal)).toThrow(
      ForbiddenException
    );
    expect(() => sanitizeAtomEventTypeUpdate({ children: [{ owner: { id: 6 } }] }, personal)).toThrow(
      ForbiddenException
    );
    expect(sanitizeAtomEventTypeUpdate({ hosts: [], children: [] }, personal)).toEqual({
      hosts: [],
      children: [],
    });
  });

  it("accepts team members and refuses others on a team event type", () => {
    const body = { users: [8], hosts: [{ userId: 9 }], children: [{ owner: { id: 8 } }] };
    expect(sanitizeAtomEventTypeUpdate(body, team)).toEqual(body);
    expect(() => sanitizeAtomEventTypeUpdate({ hosts: [{ userId: 4 }] }, team)).toThrow(ForbiddenException);
    expect(() => sanitizeAtomEventTypeUpdate({ users: [4] }, team)).toThrow(ForbiddenException);
    expect(() => sanitizeAtomEventTypeUpdate({ children: [{ owner: { id: 4 } }] }, team)).toThrow(
      ForbiddenException
    );
  });

  it("refuses entries without a usable user id instead of handing them on", () => {
    expect(() => sanitizeAtomEventTypeUpdate({ users: ["4"] }, personal)).toThrow(BadRequestException);
    expect(() => sanitizeAtomEventTypeUpdate({ users: { connect: [{ id: 4 }] } }, personal)).toThrow(
      BadRequestException
    );
    expect(() => sanitizeAtomEventTypeUpdate({ hosts: [{}] }, team)).toThrow(BadRequestException);
  });
});
