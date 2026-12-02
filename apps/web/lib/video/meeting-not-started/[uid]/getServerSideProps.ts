import type { GetServerSidePropsContext } from "next";

import { BookingRepository } from "@calcom/features/bookings/repositories/BookingRepository";
import { prisma } from "@calcom/prisma";

// change the type
export async function getServerSideProps(context: GetServerSidePropsContext) {
  const bookingRepo = new BookingRepository(prisma);
  const booking = await bookingRepo.findBookingByUid({
    bookingUid: context.query.uid as string,
  });

  if (!booking) {
    const redirect = {
      redirect: {
        destination: "/video/no-meeting-found",
        permanent: false,
      },
    } as const;

    return redirect;
  }

  // The page shows the title and the start time. Nothing else of the booking (attendees, organizer address,
  // answers, metadata) is sent to the visitor.
  const bookingObj = {
    title: booking.title,
    startTime: booking.startTime.toString(),
    endTime: booking.endTime.toString(),
  };

  return {
    props: {
      booking: bookingObj,
    },
  };
}
