-- CreateTable
CREATE TABLE "DiceRoll" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "rollerRole" TEXT NOT NULL,
    "characterId" TEXT,
    "rollerName" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "formula" TEXT NOT NULL,
    "resultsJson" TEXT NOT NULL,
    "modifier" INTEGER NOT NULL DEFAULT 0,
    "total" INTEGER NOT NULL,
    "isPrivate" BOOLEAN NOT NULL DEFAULT false,
    "label" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DiceRoll_characterId_fkey" FOREIGN KEY ("characterId") REFERENCES "Character" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "DiceRoll_createdAt_idx" ON "DiceRoll"("createdAt");

-- CreateIndex
CREATE INDEX "DiceRoll_characterId_idx" ON "DiceRoll"("characterId");
