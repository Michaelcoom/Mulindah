import { createServer } from "node:http";
import { parseArgs } from "node:util";

process.env.NODE_ENV = "production";
process.env.NEXT_TELEMETRY_DISABLED = "1";

const { values } = parseArgs({
  options: {
    hostname: { type: "string", short: "H", default: "0.0.0.0" },
    port: { type: "string", short: "p", default: process.env.PORT || "3000" },
  },
});
const host = values.hostname;
const port = Number(values.port);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid HTTP port.");

const { default: next } = await import("next");
// Give large uploads time to finish over a slower shop Wi-Fi connection.
const server = createServer({ requestTimeout: 30 * 60 * 1000 });
const app = next({ dev: false, hostname: host, port, httpServer: server });
await app.prepare();
server.on("request", app.getRequestHandler());
server.listen(port, host, () => console.log(`Mulindah is listening on http://${host}:${port}`));
