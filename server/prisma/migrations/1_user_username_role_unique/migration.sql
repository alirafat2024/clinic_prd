DROP INDEX "User_username_key";

CREATE UNIQUE INDEX "User_username_roleId_key" ON "User"("username", "roleId");
