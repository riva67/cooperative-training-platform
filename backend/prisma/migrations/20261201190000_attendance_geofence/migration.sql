-- AlterTable
ALTER TABLE "Attendance" ADD COLUMN     "checkInDistance" INTEGER,
ADD COLUMN     "checkOutDistance" INTEGER;

-- AlterTable
ALTER TABLE "TrainingOpportunity" ADD COLUMN     "latitude" DOUBLE PRECISION,
ADD COLUMN     "longitude" DOUBLE PRECISION,
ADD COLUMN     "radiusMeters" INTEGER NOT NULL DEFAULT 300;

