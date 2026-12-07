ALTER TYPE "LabItemStatus" ADD VALUE IF NOT EXISTS 'REJECTED';

CREATE TYPE "DiagnosticServiceStatus" AS ENUM (
    'REQUESTED',
    'SCHEDULED',
    'IN_PROGRESS',
    'COMPLETED',
    'REJECTED',
    'CANCELLED'
);

ALTER TABLE "Examination"
    ADD COLUMN "medicalHistory" TEXT,
    ADD COLUMN "followUpAt" TIMESTAMP(3),
    ADD COLUMN "followUpInstructions" TEXT,
    ADD COLUMN "optionalFields" JSONB;

ALTER TABLE "ClinicSetting"
    ADD COLUMN "vitalUnits" JSONB,
    ADD COLUMN "examinationFields" JSONB;

CREATE TABLE "PrescriptionAmendment" (
    "id" TEXT NOT NULL,
    "prescriptionId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "snapshot" JSONB NOT NULL,
    "authorId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PrescriptionAmendment_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PrescriptionAmendment_prescriptionId_version_key"
    ON "PrescriptionAmendment"("prescriptionId", "version");
CREATE INDEX "PrescriptionAmendment_prescriptionId_idx"
    ON "PrescriptionAmendment"("prescriptionId");
ALTER TABLE "PrescriptionAmendment"
    ADD CONSTRAINT "PrescriptionAmendment_prescriptionId_fkey"
    FOREIGN KEY ("prescriptionId") REFERENCES "Prescription"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PrescriptionAmendment"
    ADD CONSTRAINT "PrescriptionAmendment_authorId_fkey"
    FOREIGN KEY ("authorId") REFERENCES "User"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "LabRequestItem"
    ADD COLUMN "rejectionReason" TEXT,
    ADD COLUMN "rejectedAt" TIMESTAMP(3),
    ADD COLUMN "rejectedById" TEXT;
ALTER TABLE "LabResultVersion"
    ADD COLUMN "resultUnit" TEXT;
ALTER TABLE "LabRequestItem"
    ADD CONSTRAINT "LabRequestItem_rejectedById_fkey"
    FOREIGN KEY ("rejectedById") REFERENCES "User"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "DiagnosticServiceRequest" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "visitId" TEXT NOT NULL,
    "serviceId" TEXT NOT NULL,
    "serviceName" TEXT NOT NULL,
    "description" TEXT,
    "fee" DECIMAL(14,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'AFN',
    "status" "DiagnosticServiceStatus" NOT NULL DEFAULT 'REQUESTED',
    "assignedToId" TEXT,
    "requestedById" TEXT,
    "scheduledAt" TIMESTAMP(3),
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "result" TEXT,
    "clinicalNotes" TEXT,
    "rejectionReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "DiagnosticServiceRequest_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "DiagnosticServiceRequest_patientId_idx"
    ON "DiagnosticServiceRequest"("patientId");
CREATE INDEX "DiagnosticServiceRequest_visitId_idx"
    ON "DiagnosticServiceRequest"("visitId");
CREATE INDEX "DiagnosticServiceRequest_serviceId_idx"
    ON "DiagnosticServiceRequest"("serviceId");
CREATE INDEX "DiagnosticServiceRequest_assignedToId_status_idx"
    ON "DiagnosticServiceRequest"("assignedToId", "status");
CREATE INDEX "DiagnosticServiceRequest_status_scheduledAt_idx"
    ON "DiagnosticServiceRequest"("status", "scheduledAt");
ALTER TABLE "DiagnosticServiceRequest"
    ADD CONSTRAINT "DiagnosticServiceRequest_patientId_fkey"
    FOREIGN KEY ("patientId") REFERENCES "Patient"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DiagnosticServiceRequest"
    ADD CONSTRAINT "DiagnosticServiceRequest_visitId_fkey"
    FOREIGN KEY ("visitId") REFERENCES "Visit"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DiagnosticServiceRequest"
    ADD CONSTRAINT "DiagnosticServiceRequest_serviceId_fkey"
    FOREIGN KEY ("serviceId") REFERENCES "Service"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DiagnosticServiceRequest"
    ADD CONSTRAINT "DiagnosticServiceRequest_assignedToId_fkey"
    FOREIGN KEY ("assignedToId") REFERENCES "User"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "DiagnosticServiceRequest"
    ADD CONSTRAINT "DiagnosticServiceRequest_requestedById_fkey"
    FOREIGN KEY ("requestedById") REFERENCES "User"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "BillItem"
    ADD COLUMN "diagnosticServiceRequestId" TEXT;
CREATE UNIQUE INDEX "BillItem_diagnosticServiceRequestId_key"
    ON "BillItem"("diagnosticServiceRequestId");
ALTER TABLE "BillItem"
    ADD CONSTRAINT "BillItem_diagnosticServiceRequestId_fkey"
    FOREIGN KEY ("diagnosticServiceRequestId") REFERENCES "DiagnosticServiceRequest"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Document"
    ADD COLUMN "diagnosticServiceRequestId" TEXT;
CREATE INDEX "Document_diagnosticServiceRequestId_idx"
    ON "Document"("diagnosticServiceRequestId");
ALTER TABLE "Document"
    ADD CONSTRAINT "Document_diagnosticServiceRequestId_fkey"
    FOREIGN KEY ("diagnosticServiceRequestId") REFERENCES "DiagnosticServiceRequest"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
