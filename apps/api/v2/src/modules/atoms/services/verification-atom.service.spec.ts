import { BadRequestException } from "@nestjs/common";

const verifyCodeUnAuthenticated = jest.fn();
jest.mock(
  "@calcom/platform-libraries",
  () => ({
    verifyCodeUnAuthenticated: (...args: unknown[]) => verifyCodeUnAuthenticated(...args),
    verifyCodeAuthenticated: jest.fn(),
    sendEmailVerificationByCode: jest.fn(),
    checkEmailVerificationRequired: jest.fn(),
  }),
  { virtual: true }
);
jest.mock("@/modules/atoms/atoms-secondary-emails.repository", () => ({
  AtomsSecondaryEmailsRepository: class {},
}));
jest.mock("@/modules/users/users.repository", () => ({ UsersRepository: class {} }));

import { VerificationAtomsService } from "@/modules/atoms/services/verification-atom.service";

describe("VerificationAtomsService.addVerifiedEmail", () => {
  let repository: {
    getExistingSecondaryEmailByUserAndEmail: jest.Mock;
    getExistingSecondaryEmail: jest.Mock;
    addSecondaryEmailVerified: jest.Mock;
  };
  let service: VerificationAtomsService;

  beforeEach(() => {
    verifyCodeUnAuthenticated.mockReset();
    repository = {
      getExistingSecondaryEmailByUserAndEmail: jest.fn().mockResolvedValue(undefined),
      getExistingSecondaryEmail: jest.fn().mockResolvedValue(undefined),
      addSecondaryEmailVerified: jest.fn(),
    };
    service = new VerificationAtomsService(repository as never, {} as never);
  });

  it("does not store an address as verified when the code is wrong", async () => {
    verifyCodeUnAuthenticated.mockRejectedValue(new Error("Invalid verification code"));

    await expect(
      service.addVerifiedEmail({
        userId: 1,
        existingPrimaryEmail: "me@example.com",
        email: "victim@example.com",
        code: "000000",
      })
    ).rejects.toThrow(BadRequestException);
    expect(repository.addSecondaryEmailVerified).not.toHaveBeenCalled();
  });

  it("stores the address when the code sent to it is correct", async () => {
    verifyCodeUnAuthenticated.mockResolvedValue(true);

    await service.addVerifiedEmail({
      userId: 1,
      existingPrimaryEmail: "me@example.com",
      email: "mine2@example.com",
      code: "123456",
    });

    expect(verifyCodeUnAuthenticated).toHaveBeenCalledWith("mine2@example.com", "123456");
    expect(repository.addSecondaryEmailVerified).toHaveBeenCalledWith(1, "mine2@example.com");
  });

  it("accepts the code of the base address for a platform address with a client id suffix", async () => {
    verifyCodeUnAuthenticated.mockImplementation(async (email: string) => {
      if (email === "mine2@example.com") return true;
      throw new Error("Invalid verification code");
    });

    await service.addVerifiedEmail({
      userId: 1,
      existingPrimaryEmail: "me@example.com",
      email: "mine2+clientid@example.com",
      code: "123456",
    });

    expect(repository.addSecondaryEmailVerified).toHaveBeenCalledWith(1, "mine2+clientid@example.com");
  });
});

describe("VerificationAtomsService.getVerifiedEmails", () => {
  const members = [
    { id: 10, email: "alice@example.com", secondaryEmails: [{ email: "alice2@example.com" }] },
    { id: 11, email: "bob@example.com", secondaryEmails: [] },
  ];

  function setup() {
    const usersRepository = { getUserEmailsVerifiedForTeam: jest.fn().mockResolvedValue(members) };
    const service = new VerificationAtomsService({} as never, usersRepository as never);
    return service;
  }

  it("does not list a team's addresses for a caller who is not in the team", async () => {
    await expect(
      setup().getVerifiedEmails({ userId: 99, userEmail: "outsider@example.com", teamId: 5 })
    ).rejects.toThrow("not a member");
  });

  it("lists the team's addresses for a member", async () => {
    const emails = await setup().getVerifiedEmails({ userId: 10, userEmail: "alice@example.com", teamId: 5 });

    expect(emails).toEqual(
      expect.arrayContaining(["alice@example.com", "alice2@example.com", "bob@example.com"])
    );
  });
});
