const { createApp } = require("./app");
const { openDatabase } = require("./database");

const port = Number(process.env.PORT || 3000);
createApp(openDatabase()).listen(port, () => {
  console.log(`Shopkeep listening on port ${port}`);
});
