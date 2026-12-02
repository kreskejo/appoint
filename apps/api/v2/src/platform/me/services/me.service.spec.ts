import { MeService } from "@/platform/me/services/me.service";
import type { UserWithProfile } from "@/modules/users/users.repository";
import { NotFoundException } from "@nestjs/common";

jest.mock(
  "@calcom/platform-libraries/emails",
  () => ({
    sendChangeOfEmailVerification: jest.fn(),
  }),
  { virtual: true }
);

// The collaborators are replaced by plain objects below; mocking their modules keeps the test from
// loading the built platform libraries they import.
jest.mock("@/platform/schedules/schedules_2024_04_15/services/schedules.service", () => ({
  SchedulesService_2024_04_15: class {},
}));
jest.mock("@/lib/repositories/prisma-features.repository", () => ({ PrismaFeaturesRepository: class {} }));
jest.mock("@/modules/users/users.repository", () => ({ UsersRepository: class {} }));

describe("MeService.updateMe", () => {
  const user = {
    id: 42,
    email: "me@example.com",
    username: "me",
    metadata: {},
    defaultScheduleId: 7,
    isPlatformManaged: false,
  } as unknown as UserWithProfile;

  let usersRepository: { update: jest.Mock; findVerifiedSecondaryEmail: jest.Mock };
  let schedulesService: { updateUserSchedule: jest.Mock; getUserSchedule: jest.Mock };
  let featuresRepository: { checkIfFeatureIsEnabledGlobally: jest.Mock };
  let service: MeService;

  beforeEach(() => {
    usersRepository = {
      update: jest.fn().mockImplementation(async (_id: number, data: object) => ({ ...user, ...data })),
      findVerifiedSecondaryEmail: jest.fn().mockResolvedValue(null),
    };
    schedulesService = {
      updateUserSchedule: jest.fn(),
      getUserSchedule: jest.fn(),
    };
    featuresRepository = { checkIfFeatureIsEnabledGlobally: jest.fn().mockResolvedValue(true) };
    service = new MeService(usersRepository as never, schedulesService as never, featuresRepository as never);
  });

  it("refuses a default schedule that belongs to someone else", async () => {
    schedulesService.getUserSchedule.mockRejectedValue(
      new NotFoundException("Schedule with ID=999 does not exist.")
    );

    await expect(service.updateMe({ user, updateData: { defaultScheduleId: 999 } })).rejects.toThrow(
      NotFoundException
    );
    expect(schedulesService.getUserSchedule).toHaveBeenCalledWith(42, 999);
    expect(usersRepository.update).not.toHaveBeenCalled();
  });

  it("accepts a default schedule the user owns", async () => {
    schedulesService.getUserSchedule.mockResolvedValue({ id: 8, userId: 42 });

    await service.updateMe({ user, updateData: { defaultScheduleId: 8 } });

    expect(usersRepository.update).toHaveBeenCalledWith(
      42,
      expect.objectContaining({ defaultScheduleId: 8 })
    );
  });

  it("does not let the caller set the pending e-mail change through metadata", async () => {
    await service.updateMe({
      user,
      updateData: { metadata: { emailChangeWaitingForVerification: "victim@example.com", note: "kept" } },
    });

    const written = usersRepository.update.mock.calls[0][1];
    expect(written.metadata).toEqual({ note: "kept" });
  });

  it("still records a pending e-mail change itself when the e-mail is changed", async () => {
    await service.updateMe({ user, updateData: { email: "New@Example.com" } });

    const written = usersRepository.update.mock.calls[0][1];
    expect(written.email).toBeUndefined();
    expect(written.metadata).toEqual({ emailChangeWaitingForVerification: "new@example.com" });
  });
});
