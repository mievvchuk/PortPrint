import { service } from "./service.ts";
const api = service(process.env.DATA_DIR || "data", process.env.APP_KEY || "");
api.app.listen(4317, "127.0.0.1", () => {
  api.start();
  console.log("http://127.0.0.1:4317");
});
