import { once } from "node:events";
import { createServer } from "node:net";
import { join } from "node:path";
import { defineConfig } from "@playwright/test";

const directory = process.env.SPIRA_E2E_DIR;
if (!directory) {
	throw new Error("Run just e2e to build the shop in a private directory");
}

if (!process.env.SPIRA_E2E_PORT) {
	const listener = createServer().listen(0, "127.0.0.1");
	await once(listener, "listening");
	const address = listener.address();
	listener.close();
	if (!address || typeof address === "string") {
		throw new Error("Expected a loopback TCP address");
	}
	process.env.SPIRA_E2E_PORT = String(address.port);
}

const address = `127.0.0.1:${process.env.SPIRA_E2E_PORT}`;
const baseURL = `http://${address}`;

export default defineConfig({
	testDir: "e2e",
	outputDir: join(directory, "results"),
	use: { baseURL },
	webServer: {
		command: "./shop",
		cwd: directory,
		url: `${baseURL}/account/login`,
		gracefulShutdown: { signal: "SIGTERM", timeout: 5000 },
		env: {
			SPIRA_ADDR: address,
			SPIRA_PUBLIC_URL: baseURL,
			SPIRA_DSN:
				"file:shop.db?_pragma=busy_timeout(5000)&_pragma=journal_mode(WAL)",
			SPIRA_VITE_ORIGIN: "",
			SPIRA_MODEL_URL: "",
		},
	},
});
