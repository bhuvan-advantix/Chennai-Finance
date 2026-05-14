ALTER TABLE "Collection" ADD COLUMN "assignedAgentIdAtCollection" TEXT;

CREATE TABLE "AgentAssignmentHistory" (
    "id" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "fromAgentId" TEXT,
    "toAgentId" TEXT,
    "assignmentType" TEXT NOT NULL DEFAULT 'PERMANENT',
    "reason" TEXT,
    "changedById" TEXT,
    "effectiveFrom" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "effectiveTo" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgentAssignmentHistory_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "TemporaryAgentAssignment" (
    "id" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "originalAgentId" TEXT,
    "temporaryAgentId" TEXT NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "reason" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TemporaryAgentAssignment_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "Collection_assignedAgentIdAtCollection_idx" ON "Collection"("assignedAgentIdAtCollection");
CREATE INDEX "AgentAssignmentHistory_customerId_idx" ON "AgentAssignmentHistory"("customerId");
CREATE INDEX "AgentAssignmentHistory_fromAgentId_idx" ON "AgentAssignmentHistory"("fromAgentId");
CREATE INDEX "AgentAssignmentHistory_toAgentId_idx" ON "AgentAssignmentHistory"("toAgentId");
CREATE INDEX "AgentAssignmentHistory_effectiveFrom_idx" ON "AgentAssignmentHistory"("effectiveFrom");
CREATE INDEX "AgentAssignmentHistory_assignmentType_idx" ON "AgentAssignmentHistory"("assignmentType");
CREATE INDEX "TemporaryAgentAssignment_customerId_idx" ON "TemporaryAgentAssignment"("customerId");
CREATE INDEX "TemporaryAgentAssignment_temporaryAgentId_idx" ON "TemporaryAgentAssignment"("temporaryAgentId");
CREATE INDEX "TemporaryAgentAssignment_originalAgentId_idx" ON "TemporaryAgentAssignment"("originalAgentId");
CREATE INDEX "TemporaryAgentAssignment_startDate_endDate_idx" ON "TemporaryAgentAssignment"("startDate", "endDate");
CREATE INDEX "TemporaryAgentAssignment_status_idx" ON "TemporaryAgentAssignment"("status");

ALTER TABLE "Collection" ADD CONSTRAINT "Collection_assignedAgentIdAtCollection_fkey" FOREIGN KEY ("assignedAgentIdAtCollection") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AgentAssignmentHistory" ADD CONSTRAINT "AgentAssignmentHistory_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AgentAssignmentHistory" ADD CONSTRAINT "AgentAssignmentHistory_fromAgentId_fkey" FOREIGN KEY ("fromAgentId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AgentAssignmentHistory" ADD CONSTRAINT "AgentAssignmentHistory_toAgentId_fkey" FOREIGN KEY ("toAgentId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AgentAssignmentHistory" ADD CONSTRAINT "AgentAssignmentHistory_changedById_fkey" FOREIGN KEY ("changedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "TemporaryAgentAssignment" ADD CONSTRAINT "TemporaryAgentAssignment_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TemporaryAgentAssignment" ADD CONSTRAINT "TemporaryAgentAssignment_originalAgentId_fkey" FOREIGN KEY ("originalAgentId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "TemporaryAgentAssignment" ADD CONSTRAINT "TemporaryAgentAssignment_temporaryAgentId_fkey" FOREIGN KEY ("temporaryAgentId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TemporaryAgentAssignment" ADD CONSTRAINT "TemporaryAgentAssignment_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
