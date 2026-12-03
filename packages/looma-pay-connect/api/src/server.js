import { createApp } from "./app.js";

const port = 3000;
const host = "0.0.0.0";
const app = createApp({ port });

app.listen(port, host, () => {
  console.log(`Looma Pay Connect Directory API running on http://${host}:${port}`);
  if (!process.env.BRANDFETCH_CLIENT_ID) {
    console.log("Set BRANDFETCH_CLIENT_ID to include logo_url in bank responses.");
  }
});
