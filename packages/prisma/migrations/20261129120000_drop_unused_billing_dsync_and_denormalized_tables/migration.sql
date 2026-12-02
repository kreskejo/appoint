-- Removes ten tables no code reads or writes any more: team and organisation billing, organisation
-- onboarding, managed organisations, directory sync, Cal.ai phone numbers and the denormalised copy of
-- the bookings that fed the removed insights. Their rows are lost; nothing in this edition can show them.

-- The copy of the bookings was kept current by triggers on "Booking", "EventType" and users. They go
-- first, so that no booking is written into a table that is about to disappear.
DROP TRIGGER IF EXISTS booking_denorm_booking_insert_update_trigger ON "Booking";
DROP TRIGGER IF EXISTS booking_denorm_booking_delete_trigger ON "Booking";
DROP TRIGGER IF EXISTS booking_denorm_event_type_team_id_update_trigger ON "EventType";
DROP TRIGGER IF EXISTS booking_denorm_event_type_length_update_trigger ON "EventType";
DROP TRIGGER IF EXISTS booking_denorm_event_type_parent_id_update_trigger ON "EventType";
DROP TRIGGER IF EXISTS booking_denorm_user_update_trigger ON users;

DROP FUNCTION IF EXISTS trigger_refresh_booking_time_status_denormalized();
DROP FUNCTION IF EXISTS trigger_delete_booking_time_status_denormalized();
DROP FUNCTION IF EXISTS trigger_refresh_booking_time_status_denormalized_user();
DROP FUNCTION IF EXISTS refresh_booking_time_status_team_id();
DROP FUNCTION IF EXISTS refresh_booking_time_status_length();
DROP FUNCTION IF EXISTS refresh_booking_time_status_parent_id();
DROP FUNCTION IF EXISTS refresh_booking_time_status_denormalized(INTEGER);
DROP FUNCTION IF EXISTS calculate_is_team_booking(INTEGER);

-- DropView
DROP VIEW IF EXISTS "BookingTimeStatusDenormalized";

-- DropForeignKey
ALTER TABLE "AttributeToUser" DROP CONSTRAINT "AttributeToUser_createdByDSyncId_fkey";

-- DropForeignKey
ALTER TABLE "AttributeToUser" DROP CONSTRAINT "AttributeToUser_updatedByDSyncId_fkey";

-- DropForeignKey
ALTER TABLE "CalAiPhoneNumber" DROP CONSTRAINT "CalAiPhoneNumber_inboundAgentId_fkey";

-- DropForeignKey
ALTER TABLE "CalAiPhoneNumber" DROP CONSTRAINT "CalAiPhoneNumber_outboundAgentId_fkey";

-- DropForeignKey
ALTER TABLE "CalAiPhoneNumber" DROP CONSTRAINT "CalAiPhoneNumber_teamId_fkey";

-- DropForeignKey
ALTER TABLE "CalAiPhoneNumber" DROP CONSTRAINT "CalAiPhoneNumber_userId_fkey";

-- DropForeignKey
ALTER TABLE "DSyncData" DROP CONSTRAINT "DSyncData_organizationId_fkey";

-- DropForeignKey
ALTER TABLE "DSyncTeamGroupMapping" DROP CONSTRAINT "DSyncTeamGroupMapping_directoryId_fkey";

-- DropForeignKey
ALTER TABLE "DSyncTeamGroupMapping" DROP CONSTRAINT "DSyncTeamGroupMapping_teamId_fkey";

-- DropForeignKey
ALTER TABLE "ManagedOrganization" DROP CONSTRAINT "ManagedOrganization_managedOrganizationId_fkey";

-- DropForeignKey
ALTER TABLE "ManagedOrganization" DROP CONSTRAINT "ManagedOrganization_managerOrganizationId_fkey";

-- DropForeignKey
ALTER TABLE "MonthlyProration" DROP CONSTRAINT "MonthlyProration_organizationBillingId_fkey";

-- DropForeignKey
ALTER TABLE "MonthlyProration" DROP CONSTRAINT "MonthlyProration_teamBillingId_fkey";

-- DropForeignKey
ALTER TABLE "MonthlyProration" DROP CONSTRAINT "MonthlyProration_teamId_fkey";

-- DropForeignKey
ALTER TABLE "OrganizationBilling" DROP CONSTRAINT "OrganizationBilling_teamId_fkey";

-- DropForeignKey
ALTER TABLE "OrganizationOnboarding" DROP CONSTRAINT "OrganizationOnboarding_createdById_fkey";

-- DropForeignKey
ALTER TABLE "OrganizationOnboarding" DROP CONSTRAINT "OrganizationOnboarding_organizationId_fkey";

-- DropForeignKey
ALTER TABLE "SeatChangeLog" DROP CONSTRAINT "SeatChangeLog_organizationBillingId_fkey";

-- DropForeignKey
ALTER TABLE "SeatChangeLog" DROP CONSTRAINT "SeatChangeLog_processedInProrationId_fkey";

-- DropForeignKey
ALTER TABLE "SeatChangeLog" DROP CONSTRAINT "SeatChangeLog_teamBillingId_fkey";

-- DropForeignKey
ALTER TABLE "SeatChangeLog" DROP CONSTRAINT "SeatChangeLog_teamId_fkey";

-- DropForeignKey
ALTER TABLE "TeamBilling" DROP CONSTRAINT "TeamBilling_teamId_fkey";

-- DropTable
DROP TABLE "BookingDenormalized";

-- DropTable
DROP TABLE "CalAiPhoneNumber";

-- DropTable
DROP TABLE "DSyncData";

-- DropTable
DROP TABLE "DSyncTeamGroupMapping";

-- DropTable
DROP TABLE "ManagedOrganization";

-- DropTable
DROP TABLE "MonthlyProration";

-- DropTable
DROP TABLE "OrganizationBilling";

-- DropTable
DROP TABLE "OrganizationOnboarding";

-- DropTable
DROP TABLE "SeatChangeLog";

-- DropTable
DROP TABLE "TeamBilling";

-- DropEnum
DROP TYPE "BillingMode";

-- DropEnum
DROP TYPE "BillingPeriod";

-- DropEnum
DROP TYPE "PhoneNumberSubscriptionStatus";

-- DropEnum
DROP TYPE "ProrationStatus";

-- DropEnum
DROP TYPE "SeatChangeType";

