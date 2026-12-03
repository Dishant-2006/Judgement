const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const express = require("express");
const {
  createOriginPolicy,
  parseFrontendOrigins,
} = require("../server/cors");
const {
  DEPLOYED_BACKEND_URL,
  selectBackendUrl,
  selectGameLink,
} = require("../client/js/deployment");

const localExpress = {
  hostname: "localhost",
  port: "3000",
  origin: "http://localhost:3000",
};
const liveServer = {
  hostname: "localhost",
  port: "5500",
  origin: "http://localhost:5500",
};
const vercel = {
  hostname: "judgement-example.vercel.app",
  port: "",
  origin: "https://judgement-example.vercel.app",
};

test("deployment URL selection preserves Express LAN links and uses Render elsewhere", () => {
  assert.equal(selectBackendUrl(localExpress), localExpress.origin);
  assert.equal(selectBackendUrl(liveServer), DEPLOYED_BACKEND_URL);
  assert.equal(selectBackendUrl(vercel), DEPLOYED_BACKEND_URL);

  const lanUrl = "http://192.168.1.42:3000";
  assert.equal(selectGameLink(localExpress, lanUrl), lanUrl);
  assert.equal(selectGameLink(liveServer, lanUrl), liveServer.origin);
  assert.equal(selectGameLink(vercel, lanUrl), vercel.origin);
});

test("deployment override remains available for controlled environments", () => {
  assert.equal(selectBackendUrl(vercel, "https://backend.example.test"), "https://backend.example.test");
});

test("frontend script order loads the vendored Socket.IO library and deployment helper first", () => {
  const html = fs.readFileSync(path.join(__dirname, "../client/index.html"), "utf8");
  const scripts = [...html.matchAll(/<script\s+src="([^"]+)"/g)].map((match) => match[1]);
  const position = (src) => scripts.indexOf(src);

  assert.ok(position("vendor/socket.io.min.js") >= 0);
  assert.ok(position("js/deployment.js") < position("js/socket.js"));
  assert.ok(position("vendor/socket.io.min.js") < position("js/socket.js"));
  assert.ok(position("js/socket.js") < position("js/ui.js"));
  assert.ok(position("js/ui.js") < position("js/lobby.js"));
  assert.ok(position("js/lobby.js") < position("js/game.js"));
  assert.ok(position("js/game.js") < position("js/app.js"));
  assert.equal(fs.existsSync(path.join(__dirname, "../client/vendor/socket.io.min.js")), true);
});

test("configured frontend and local origins are accepted; unapproved browser origins are rejected", () => {
  const policy = createOriginPolicy("https://judgement-example.vercel.app");
  assert.equal(policy.isAllowedBrowserOrigin("https://judgement-example.vercel.app"), true);
  assert.equal(policy.isAllowedBrowserOrigin("http://localhost:3000"), true);
  assert.equal(policy.isAllowedBrowserOrigin("http://localhost:5500"), true);
  assert.equal(policy.isAllowedBrowserOrigin("https://attacker.example"), false);
  assert.throws(() => parseFrontendOrigins("not a URL"), /Invalid FRONTEND_URL/);
  assert.throws(() => parseFrontendOrigins("https://example.com/path"), /origins only/);
});

test("Socket.IO polling CORS and WebSocket upgrades reject unapproved browser origins", async () => {
  const policy = createOriginPolicy("https://judgement-example.vercel.app");
  const options = policy.createSocketOptions();

  await new Promise((resolve, reject) => {
    options.cors.origin("https://judgement-example.vercel.app", (error, allowed) => {
      if (error) return reject(error);
      assert.equal(allowed, true);
      resolve();
    });
  });
  await new Promise((resolve) => {
    options.cors.origin("https://attacker.example", (error, allowed) => {
      assert.ok(error);
      assert.equal(allowed, undefined);
      resolve();
    });
  });

  await new Promise((resolve) => {
    options.allowRequest({ headers: { origin: "https://judgement-example.vercel.app" } }, (error, allowed) => {
      assert.ifError(error);
      assert.equal(allowed, true);
      resolve();
    });
  });
  await new Promise((resolve) => {
    options.allowRequest({ headers: { origin: "https://attacker.example" } }, (error, allowed) => {
      assert.ifError(error);
      assert.equal(allowed, false);
      resolve();
    });
  });
});

test("API CORS permits configured origin and returns complete OPTIONS preflight headers", async (t) => {
  const policy = createOriginPolicy("https://judgement-example.vercel.app");
  const app = express();
  app.use("/api", policy.createApiCorsMiddleware());
  app.get("/api/info", (_req, res) => res.json({ serverOnline: true }));
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());

  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const response = await fetch(`${baseUrl}/api/info`, {
    headers: { Origin: "https://judgement-example.vercel.app" },
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("access-control-allow-origin"), "https://judgement-example.vercel.app");
  assert.match(response.headers.get("vary"), /Origin/i);

  const preflight = await fetch(`${baseUrl}/api/info`, {
    method: "OPTIONS",
    headers: {
      Origin: "https://judgement-example.vercel.app",
      "Access-Control-Request-Method": "GET",
      "Access-Control-Request-Headers": "Content-Type",
    },
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("access-control-allow-origin"), "https://judgement-example.vercel.app");
  assert.match(preflight.headers.get("access-control-allow-methods"), /GET/);
  assert.match(preflight.headers.get("access-control-allow-headers"), /content-type/i);
  assert.match(preflight.headers.get("vary"), /Origin/i);
  assert.equal(preflight.headers.has("access-control-allow-credentials"), false);

  const rejected = await fetch(`${baseUrl}/api/info`, {
    headers: { Origin: "https://attacker.example" },
  });
  assert.equal(rejected.status, 403);
  assert.equal(rejected.headers.has("access-control-allow-origin"), false);
});

test("Origin-less non-browser API and Socket.IO requests are handled separately from browser allowlisting", async (t) => {
  const policy = createOriginPolicy("https://judgement-example.vercel.app");
  assert.equal(policy.isAllowedBrowserOrigin(undefined), false);
  assert.equal(policy.isAllowedRequestOrigin(undefined), true);
  const options = policy.createSocketOptions();
  await new Promise((resolve) => {
    options.allowRequest({ headers: {} }, (_error, allowed) => {
      assert.equal(allowed, true);
      resolve();
    });
  });

  const app = express();
  app.use("/api", policy.createApiCorsMiddleware());
  app.get("/api/info", (_req, res) => res.json({ serverOnline: true }));
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());

  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/info`);
  assert.equal(response.status, 200);
  assert.equal(response.headers.has("access-control-allow-origin"), false);
});
