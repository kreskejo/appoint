-- Removes seven more tables no code reads or writes: the attribute sync of integrations (three
-- tables), internal notes on bookings, the permissions of roles, the calendar cache and the audit of
-- watchlist events, and the view "BookingTimeStatus" of the removed insights. Their rows are lost;
-- nothing in this edition can show them.

-- DropView
DROP VIEW IF EXISTS "BookingTimeStatus";

-- DropForeignKey
ALTER TABLE "AttributeSyncFieldMapping" DROP CONSTRAINT "AttributeSyncFieldMapping_attributeId_fkey";

-- DropForeignKey
ALTER TABLE "AttributeSyncFieldMapping" DROP CONSTRAINT "AttributeSyncFieldMapping_integrationAttributeSyncId_fkey";

-- DropForeignKey
ALTER TABLE "AttributeSyncRule" DROP CONSTRAINT "AttributeSyncRule_integrationAttributeSyncId_fkey";

-- DropForeignKey
ALTER TABLE "BookingInternalNote" DROP CONSTRAINT "BookingInternalNote_bookingId_fkey";

-- DropForeignKey
ALTER TABLE "BookingInternalNote" DROP CONSTRAINT "BookingInternalNote_createdById_fkey";

-- DropForeignKey
ALTER TABLE "BookingInternalNote" DROP CONSTRAINT "BookingInternalNote_notePresetId_fkey";

-- DropForeignKey
ALTER TABLE "CalendarCache" DROP CONSTRAINT "CalendarCache_credentialId_fkey";

-- DropForeignKey
ALTER TABLE "IntegrationAttributeSync" DROP CONSTRAINT "IntegrationAttributeSync_credentialId_fkey";

-- DropForeignKey
ALTER TABLE "IntegrationAttributeSync" DROP CONSTRAINT "IntegrationAttributeSync_organizationId_fkey";

-- DropForeignKey
ALTER TABLE "RolePermission" DROP CONSTRAINT "RolePermission_roleId_fkey";

-- DropTable
DROP TABLE "AttributeSyncFieldMapping";

-- DropTable
DROP TABLE "AttributeSyncRule";

-- DropTable
DROP TABLE "BookingInternalNote";

-- DropTable
DROP TABLE "CalendarCache";

-- DropTable
DROP TABLE "IntegrationAttributeSync";

-- DropTable
DROP TABLE "RolePermission";

-- DropTable
DROP TABLE "WatchlistEventAudit";

