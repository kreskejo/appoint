import { EventTypesRepository_2024_06_14 } from "@/platform/event-types/event-types_2024_06_14/event-types.repository";
import { AvailableSlotsService } from "@/lib/services/available-slots.service";
import { MembershipsRepository } from "@/modules/memberships/memberships.repository";
import { MembershipsService } from "@/modules/memberships/services/memberships.service";
import { SlotsInputService_2024_09_04 } from "@/modules/slots/slots-2024-09-04/services/slots-input.service";
import { SlotsOutputService_2024_09_04 } from "@/modules/slots/slots-2024-09-04/services/slots-output.service";
import { SlotsRepository_2024_09_04 } from "@/modules/slots/slots-2024-09-04/slots.repository";
import { TeamsRepository } from "@/modules/teams/teams/teams.repository";
import {
  BadRequestException,
  ForbiddenException,
  UnauthorizedException,
  UnprocessableEntityException,
} from "@nestjs/common";
import { Test } from "@nestjs/testing";

import { MAX_RESERVATION_DURATION, SlotsService_2024_09_04 } from "./slots.service";

describe("SlotsService_2024_09_04 reservations", () => {
  let service: SlotsService_2024_09_04;

  const slotsRepository = {
    getByUid: jest.fn(),
    findActiveOverlappingBooking: jest.fn(),
    findActiveOverlappingBookingHostIds: jest.fn(),
    countOverlappingSlotReservations: jest.fn(),
    getOverlappingSlotReservation: jest.fn(),
    createSlot: jest.fn(),
    updateSlot: jest.fn(),
  };
  const eventTypesRepository = { getEventTypeWithHosts: jest.fn() };
  const membershipsService = { haveMembershipsInCommon: jest.fn() };

  const personalEventType = {
    id: 10,
    userId: 4,
    teamId: null,
    length: 30,
    seatsPerTimeSlot: null,
    schedulingType: null,
    metadata: null,
    hosts: [],
  };
  const roundRobinEventType = {
    id: 22,
    userId: null,
    teamId: 2,
    length: 30,
    seatsPerTimeSlot: null,
    schedulingType: "ROUND_ROBIN",
    metadata: null,
    hosts: [
      { userId: 8, isFixed: false },
      { userId: 9, isFixed: false },
    ],
  };
  const input = { eventTypeId: 10, slotStart: "2030-01-15T10:00:00.000Z" };

  beforeEach(async () => {
    jest.resetAllMocks();
    slotsRepository.getByUid.mockResolvedValue({ id: 1, uid: "res-1", eventTypeId: 10 });
    slotsRepository.findActiveOverlappingBooking.mockResolvedValue(null);
    slotsRepository.findActiveOverlappingBookingHostIds.mockResolvedValue([]);
    slotsRepository.countOverlappingSlotReservations.mockResolvedValue(0);
    slotsRepository.getOverlappingSlotReservation.mockResolvedValue(null);
    slotsRepository.createSlot.mockResolvedValue({ uid: "new" });
    slotsRepository.updateSlot.mockResolvedValue({ uid: "res-1" });
    eventTypesRepository.getEventTypeWithHosts.mockResolvedValue(personalEventType);
    membershipsService.haveMembershipsInCommon.mockResolvedValue(false);

    const module = await Test.createTestingModule({
      providers: [
        SlotsService_2024_09_04,
        { provide: SlotsInputService_2024_09_04, useValue: {} },
        { provide: EventTypesRepository_2024_06_14, useValue: eventTypesRepository },
        { provide: SlotsRepository_2024_09_04, useValue: slotsRepository },
        {
          provide: SlotsOutputService_2024_09_04,
          useValue: { getReservationSlotCreated: jest.fn().mockImplementation((slot) => slot) },
        },
        { provide: AvailableSlotsService, useValue: {} },
        { provide: MembershipsService, useValue: membershipsService },
        { provide: MembershipsRepository, useValue: {} },
        { provide: TeamsRepository, useValue: {} },
      ],
    }).compile();
    service = module.get(SlotsService_2024_09_04);
  });

  describe("updateReservedSlot and reservationDuration", () => {
    it("refuses a custom reservationDuration from an anonymous caller", async () => {
      await expect(
        service.updateReservedSlot({ ...input, reservationDuration: 525600 }, "res-1")
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        service.updateReservedSlot({ ...input, reservationDuration: 60 }, "res-1")
      ).rejects.toBeInstanceOf(UnauthorizedException);
      expect(slotsRepository.updateSlot).not.toHaveBeenCalled();
    });

    it("refuses a custom reservationDuration from a user unrelated to the event type", async () => {
      await expect(
        service.updateReservedSlot({ ...input, reservationDuration: 60 }, "res-1", 6)
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(slotsRepository.updateSlot).not.toHaveBeenCalled();
    });

    it("lets the event type owner choose a duration, up to the maximum", async () => {
      await service.updateReservedSlot({ ...input, reservationDuration: 60 }, "res-1", 4);
      expect(slotsRepository.updateSlot).toHaveBeenCalledWith(
        10,
        expect.any(String),
        expect.any(String),
        1,
        60
      );

      await expect(
        service.updateReservedSlot(
          { ...input, reservationDuration: MAX_RESERVATION_DURATION + 1 },
          "res-1",
          4
        )
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        service.reserveSlot({ ...input, reservationDuration: MAX_RESERVATION_DURATION + 1 }, 4)
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it("keeps anonymous updates with the default duration working and ignores the own reservation", async () => {
      await service.updateReservedSlot(input, "res-1");
      expect(slotsRepository.getOverlappingSlotReservation).toHaveBeenCalledWith(
        10,
        expect.any(String),
        expect.any(String),
        "res-1"
      );
      expect(slotsRepository.updateSlot).toHaveBeenCalledWith(
        10,
        expect.any(String),
        expect.any(String),
        1,
        5
      );
    });
  });

  describe("round-robin event types", () => {
    const rrInput = { eventTypeId: 22, slotStart: "2030-01-15T10:00:00.000Z" };

    beforeEach(() => {
      eventTypesRepository.getEventTypeWithHosts.mockResolvedValue(roundRobinEventType);
    });

    it("reserves a slot while a host is free", async () => {
      slotsRepository.findActiveOverlappingBooking.mockResolvedValue({ attendees: [{}], status: "ACCEPTED" });
      slotsRepository.findActiveOverlappingBookingHostIds.mockResolvedValue([8]);
      await expect(service.reserveSlot(rrInput)).resolves.toEqual({ uid: "new" });
    });

    it("refuses when every host is booked at that time", async () => {
      slotsRepository.findActiveOverlappingBooking.mockResolvedValue({ attendees: [{}], status: "ACCEPTED" });
      slotsRepository.findActiveOverlappingBookingHostIds.mockResolvedValue([8, 9]);
      await expect(service.reserveSlot(rrInput)).rejects.toBeInstanceOf(UnprocessableEntityException);
      expect(slotsRepository.createSlot).not.toHaveBeenCalled();
    });

    it("refuses when the free hosts are all taken by reservations already held", async () => {
      slotsRepository.countOverlappingSlotReservations.mockResolvedValue(2);
      await expect(service.reserveSlot(rrInput)).rejects.toBeInstanceOf(UnprocessableEntityException);

      slotsRepository.countOverlappingSlotReservations.mockResolvedValue(1);
      await expect(service.reserveSlot(rrInput)).resolves.toEqual({ uid: "new" });
    });

    it("refuses when a fixed host is booked", async () => {
      eventTypesRepository.getEventTypeWithHosts.mockResolvedValue({
        ...roundRobinEventType,
        hosts: [
          { userId: 7, isFixed: true },
          { userId: 8, isFixed: false },
        ],
      });
      slotsRepository.findActiveOverlappingBookingHostIds.mockResolvedValue([7]);
      await expect(service.reserveSlot(rrInput)).rejects.toBeInstanceOf(UnprocessableEntityException);
    });
  });
});
