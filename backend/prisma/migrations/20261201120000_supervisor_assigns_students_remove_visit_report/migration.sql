-- The training provider no longer sends "visit reports" (تقرير زيارة): remove any that exist, then drop the type.
DELETE FROM "Report" WHERE "type" = 'VISIT';

-- AlterEnum
BEGIN;
CREATE TYPE "ReportType_new" AS ENUM ('WEEKLY', 'FINAL', 'APPROVAL', 'ABSENCE_WARNING');
ALTER TABLE "Report" ALTER COLUMN "type" TYPE "ReportType_new" USING ("type"::text::"ReportType_new");
ALTER TYPE "ReportType" RENAME TO "ReportType_old";
ALTER TYPE "ReportType_new" RENAME TO "ReportType";
DROP TYPE "ReportType_old";
COMMIT;

-- AlterTable
ALTER TABLE "Student" ADD COLUMN     "academicSupervisorId" INTEGER;

-- AddForeignKey
ALTER TABLE "Student" ADD CONSTRAINT "Student_academicSupervisorId_fkey" FOREIGN KEY ("academicSupervisorId") REFERENCES "AcademicSupervisor"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Students already placed keep the academic supervisor of their latest placement.
UPDATE "Student" s SET "academicSupervisorId" = (
  SELECT a."academicSupervisorId" FROM "TrainingAssignment" a WHERE a."studentId" = s."id" ORDER BY a."id" DESC LIMIT 1
) WHERE EXISTS (SELECT 1 FROM "TrainingAssignment" a WHERE a."studentId" = s."id");
