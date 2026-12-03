require("dotenv").config();
const path = require("path");
const os = require("os");
const http = require("http");
const express = require("express");
const { Server } = require("socket.io");

const { registerSocketHandlers, rooms } = require("./socket/handlers");
const { createOriginPolicy } = require("./cors");

const app = express();
const server = http.createServer(app);

// Blank FRONTEND_URL is a temporary permissive bootstrap. Configure it in
// Render before production use; invalid configured origins fail startup.
const originPolicy = createOriginPolicy(process.env.FRONTEND_URL || "");
const io = new Server(server, originPolicy.createSocketOptions());

const PORT = parseInt(process.env.PORT, 10) || 3000;
const HOST = "0.0.0.0";

// Serve static client assets
app.use(express.static(path.join(__dirname, "../client")));

// Simple JSON parser
app.use(express.json());

// The Vercel frontend calls /api/info directly, outside Socket.IO's CORS handling.
app.use("/api", originPolicy.createApiCorsMiddleware());

// Health check endpoint for LAN diagnostic testing
app.get("/health", (req, res) => {
  res.json({
    status: "ok",
    uptime: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
    activeRooms: rooms.size,
  });
});

// Provide server info and detected LAN IP to clients
app.get("/api/info", (req, res) => {
  const lanInfo = getLocalLanIp();
  const allIps = getAllLanIps();
  res.json({
    serverOnline: true,
    lanIp: lanInfo.ip,
    lanUrl: lanInfo.ip ? `http://${lanInfo.ip}:${PORT}` : null,
    interfaceName: lanInfo.name,
    allLanUrls: allIps.map((item) => ({
      name: item.name,
      ip: item.ip,
      url: `http://${item.ip}:${PORT}`,
    })),
    port: PORT,
  });
});

// Fallback to index.html for SPA routing
app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "../client/index.html"));
});

// Register real-time game socket events
registerSocketHandlers(io);

/**
 * Returns all active non-loopback IPv4 network interfaces.
 * Filters out internal, virtual, and docker interfaces where possible.
 * @returns {Array<{ name: string, ip: string, isWifi: boolean }>}
 */
function getAllLanIps() {
  const interfaces = os.networkInterfaces();
  const results = [];

  const VIRTUAL_REGEX =
    /virtual|vethernet|wsl|vbox|vmware|docker|loopback|pseudo/i;
  const WIFI_REGEX = /wi-?fi|wlan|wireless|airport|en0|wlan0/i;

  for (const name of Object.keys(interfaces)) {
    const isVirtual = VIRTUAL_REGEX.test(name);
    const isWifi = WIFI_REGEX.test(name);

    for (const iface of interfaces[name]) {
      if (
        iface.family === "IPv4" &&
        !iface.internal &&
        iface.address !== "127.0.0.1"
      ) {
        results.push({
          name,
          ip: iface.address,
          isWifi,
          isVirtual,
        });
      }
    }
  }

  // Sort: Real Wi-Fi first, then other physical adapters, virtual last
  results.sort((a, b) => {
    if (a.isWifi && !b.isWifi) return -1;
    if (!a.isWifi && b.isWifi) return 1;
    if (!a.isVirtual && b.isVirtual) return -1;
    if (a.isVirtual && !b.isVirtual) return 1;
    return 0;
  });

  return results;
}

/**
 * Finds the local machine's best private IPv4 address on the LAN/Hotspot.
 * @returns {{ ip: string|null, name: string|null }}
 */
function getLocalLanIp() {
  const all = getAllLanIps();
  if (all.length > 0) {
    return { ip: all[0].ip, name: all[0].name };
  }
  return { ip: null, name: null };
}

// Start HTTP server on 0.0.0.0
server.listen(PORT, HOST, () => {
  const primary = getLocalLanIp();
  const all = getAllLanIps();
  const localUrl = `http://localhost:${PORT}`;

  console.log("\n============================================================");
  console.log("              🂠  JUDGEMENT MULTIPLAYER SERVER 🂠            ");
  console.log("============================================================");
  console.log(` [SERVER] Listening on 0.0.0.0:${PORT}\n`);
  console.log(` Local access:  ${localUrl}`);

  if (primary.ip) {
    console.log(
      ` LAN / Hotspot: http://${primary.ip}:${PORT}  (${primary.name || "Wi-Fi"})`,
    );
  } else {
    console.log(" LAN / Hotspot: Not detected");
  }

  if (all.length > 1) {
    console.log("\n Additional Network Interfaces:");
    all.slice(1).forEach((item) => {
      console.log(`   - ${item.name}: http://${item.ip}:${PORT}`);
    });
  }

  console.log("\n Connect other phones/laptops to the same Wi-Fi/Hotspot");
  console.log(` and open: http://${primary.ip || "LAN-IP"}:${PORT}`);
  console.log("============================================================\n");
});
