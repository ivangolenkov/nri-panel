-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_CallRoom" (
    "id" TEXT NOT NULL PRIMARY KEY DEFAULT 'default',
    "roomSlug" TEXT NOT NULL DEFAULT 'main',
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "pinnedIdentity" TEXT,
    "updatedAt" DATETIME NOT NULL
);
INSERT INTO "new_CallRoom" ("id", "isActive", "roomSlug", "updatedAt") SELECT "id", "isActive", "roomSlug", "updatedAt" FROM "CallRoom";
DROP TABLE "CallRoom";
ALTER TABLE "new_CallRoom" RENAME TO "CallRoom";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
