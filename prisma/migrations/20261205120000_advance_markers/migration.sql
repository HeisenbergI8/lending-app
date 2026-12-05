-- Advance markers: labels over loans that will pay back an advance the Admin took.
-- Two new tables only; no existing table, column or row changes.
-- CreateTable
CREATE TABLE "AdvanceMarker" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "lenderId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "colorHex" TEXT NOT NULL,
    "note" TEXT,
    "targetCentavos" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdvanceMarker_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdvanceMarkerLoan" (
    "id" TEXT NOT NULL,
    "markerId" TEXT NOT NULL,
    "loanId" TEXT NOT NULL,
    "amountCentavos" INTEGER NOT NULL,
    "collectedAtMarkCentavos" INTEGER NOT NULL,

    CONSTRAINT "AdvanceMarkerLoan_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AdvanceMarker_userId_lenderId_idx" ON "AdvanceMarker"("userId", "lenderId");

-- CreateIndex
CREATE INDEX "AdvanceMarkerLoan_loanId_idx" ON "AdvanceMarkerLoan"("loanId");

-- CreateIndex
CREATE UNIQUE INDEX "AdvanceMarkerLoan_markerId_loanId_key" ON "AdvanceMarkerLoan"("markerId", "loanId");

-- AddForeignKey
ALTER TABLE "AdvanceMarker" ADD CONSTRAINT "AdvanceMarker_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdvanceMarker" ADD CONSTRAINT "AdvanceMarker_lenderId_fkey" FOREIGN KEY ("lenderId") REFERENCES "Lender"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdvanceMarkerLoan" ADD CONSTRAINT "AdvanceMarkerLoan_markerId_fkey" FOREIGN KEY ("markerId") REFERENCES "AdvanceMarker"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdvanceMarkerLoan" ADD CONSTRAINT "AdvanceMarkerLoan_loanId_fkey" FOREIGN KEY ("loanId") REFERENCES "Loan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

