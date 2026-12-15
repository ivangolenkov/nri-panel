-- CreateTable
CREATE TABLE "CallRoom" (
    "id" TEXT NOT NULL PRIMARY KEY DEFAULT 'default',
    "roomSlug" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" DATETIME NOT NULL
);
