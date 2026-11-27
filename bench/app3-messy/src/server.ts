import { openDatabase } from "./db.js";
import { createApp } from "./app.js";

const port = Number(process.env.PORT ?? 3000);
const dbFile = process.env.DB_FILE ?? "bookmarks.sqlite";

const db = await openDatabase(dbFile);
const app = createApp(db);

const server = app.listen(port, () => {
  console.log(`Bookmarks app listening on port ${port}`);
});

function shutdown(): void {
  server.close(async () => {
    await db.close();
    process.exit(0);
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
