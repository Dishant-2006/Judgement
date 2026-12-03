const LOCAL_DEVELOPMENT_ORIGINS = new Set([
  "http://localhost:3000",
  "http://127.0.0.1:3000",
  "http://localhost:5500",
  "http://127.0.0.1:5500",
]);

function parseFrontendOrigins(frontendUrl = "") {
  const values = frontendUrl.split(",").map((value) => value.trim()).filter(Boolean);
  const origins = [];

  for (const value of values) {
    let parsed;
    try {
      parsed = new URL(value);
    } catch {
      throw new Error(`[CORS] Invalid FRONTEND_URL origin: ${value}`);
    }

    if (
      !["http:", "https:"].includes(parsed.protocol) ||
      parsed.username ||
      parsed.password ||
      parsed.pathname !== "/" ||
      parsed.search ||
      parsed.hash
    ) {
      throw new Error(`[CORS] FRONTEND_URL must contain origins only: ${value}`);
    }
    origins.push(parsed.origin);
  }

  return [...new Set(origins)];
}

function createOriginPolicy(frontendUrl = "") {
  const allowedFrontendOrigins = parseFrontendOrigins(frontendUrl);
  const allowAllBrowserOrigins = !frontendUrl.trim();

  function isAllowedBrowserOrigin(origin) {
    return (
      typeof origin === "string" &&
      (allowAllBrowserOrigins ||
        allowedFrontendOrigins.includes(origin) ||
        LOCAL_DEVELOPMENT_ORIGINS.has(origin))
    );
  }

  // Origin-less requests are non-browser traffic; absence is not authentication.
  function isAllowedRequestOrigin(origin) {
    return origin === undefined || origin === null || origin === ""
      ? true
      : isAllowedBrowserOrigin(origin);
  }

  function createSocketOptions() {
    return {
      cors: {
        origin: (origin, callback) => {
          if (isAllowedRequestOrigin(origin)) return callback(null, true);
          return callback(new Error("Origin is not allowed by Socket.IO CORS."));
        },
        methods: ["GET", "POST"],
      },
      // CORS covers polling; check browser origins on WebSocket upgrades as well.
      allowRequest: (request, callback) => {
        callback(null, isAllowedRequestOrigin(request.headers.origin));
      },
      transports: ["websocket", "polling"],
    };
  }

  function createApiCorsMiddleware() {
    return (req, res, next) => {
      const origin = req.headers.origin;
      if (origin && !isAllowedBrowserOrigin(origin)) {
        return res.status(403).json({ error: "Origin is not allowed." });
      }
      if (origin) {
        res.setHeader("Access-Control-Allow-Origin", origin);
        res.vary("Origin");
      }
      if (req.method === "OPTIONS") {
        res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
        res.setHeader("Access-Control-Allow-Headers", "Content-Type");
        return res.sendStatus(204);
      }
      return next();
    };
  }

  return {
    allowedFrontendOrigins,
    allowAllBrowserOrigins,
    isAllowedBrowserOrigin,
    isAllowedRequestOrigin,
    createSocketOptions,
    createApiCorsMiddleware,
  };
}

module.exports = { createOriginPolicy, parseFrontendOrigins };
