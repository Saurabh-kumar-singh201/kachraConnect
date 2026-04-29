require("dotenv").config();

const express = require("express");
const cors = require("cors");
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const {
  ensureDataFiles,
  readCollection,
  writeCollection,
  createId,
} = require("./src/store");
const { requireAuth, signToken } = require("./src/auth");

const app = express();
const PORT = process.env.PORT || 4000;
const JWT_SECRET = process.env.JWT_SECRET || "kachraconnect-local-secret";
const uploadsDir = path.join(__dirname, "uploads");

fs.mkdirSync(uploadsDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, callback) => {
    callback(null, uploadsDir);
  },
  filename: (_req, file, callback) => {
    const safeName = `${Date.now()}-${file.originalname.replace(/\s+/g, "-")}`;
    callback(null, safeName);
  },
});

const upload = multer({ storage });

app.use(
  cors({
    origin: true,
    credentials: true,
  })
);
app.use(express.json());
app.use("/uploads", express.static(uploadsDir));

function sanitizeUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    city: user.city,
    points: user.points,
    badges: user.badges,
  };
}

function addNotification(notifications, userId, message) {
  notifications.unshift({
    id: createId("notif"),
    userId,
    message,
    createdAt: new Date().toISOString(),
  });
}

app.get("/api/health", async (_req, res) => {
  await ensureDataFiles();
  res.json({ ok: true, message: "KachraConnect backend is running." });
});

app.post("/api/auth/register", async (req, res) => {
  await ensureDataFiles();
  const { name, email, city, password } = req.body;

  if (!name || !email || !city || !password) {
    return res.status(400).json({ message: "All registration fields are required." });
  }

  const users = await readCollection("users");
  const existingUser = users.find(
    (user) => user.email.toLowerCase() === String(email).toLowerCase()
  );

  if (existingUser) {
    return res.status(409).json({ message: "An account with this email already exists." });
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const user = {
    id: createId("user"),
    name,
    email,
    city,
    passwordHash,
    points: 0,
    badges: ["First Login"],
    createdAt: new Date().toISOString(),
  };

  users.push(user);
  await writeCollection("users", users);

  const notifications = await readCollection("notifications");
  addNotification(
    notifications,
    user.id,
    "Welcome to KachraConnect. Your dashboard is ready."
  );
  await writeCollection("notifications", notifications);

  const token = signToken(user, JWT_SECRET);
  res.status(201).json({
    message: "Account created successfully.",
    token,
    user: sanitizeUser(user),
  });
});

app.post("/api/auth/login", async (req, res) => {
  await ensureDataFiles();
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ message: "Email and password are required." });
  }

  const users = await readCollection("users");
  const user = users.find(
    (entry) => entry.email.toLowerCase() === String(email).toLowerCase()
  );

  if (!user) {
    return res.status(401).json({ message: "No account found for this email." });
  }

  const isValid = await bcrypt.compare(password, user.passwordHash);

  if (!isValid) {
    return res.status(401).json({ message: "Incorrect password." });
  }

  const token = signToken(user, JWT_SECRET);
  res.json({
    message: "Logged in successfully.",
    token,
    user: sanitizeUser(user),
  });
});

app.post("/api/newsletter", async (req, res) => {
  await ensureDataFiles();
  const { name, email, city } = req.body;

  if (!name || !email || !city) {
    return res.status(400).json({ message: "Name, email, and city are required." });
  }

  const subscribers = await readCollection("newsletter");
  subscribers.push({
    id: createId("sub"),
    name,
    email,
    city,
    createdAt: new Date().toISOString(),
  });
  await writeCollection("newsletter", subscribers);

  res.status(201).json({
    message: `Thanks, ${name}. You're on the list for cleaner-city updates in ${city}.`,
  });
});

app.post(
  "/api/reports",
  requireAuth(JWT_SECRET),
  upload.single("photo"),
  async (req, res) => {
    await ensureDataFiles();
    const { issueType, description, address, latitude, longitude } = req.body;

    if (!issueType || !description) {
      return res.status(400).json({ message: "Issue type and description are required." });
    }

    const parsedLatitude =
      latitude === undefined || latitude === "" ? null : Number.parseFloat(latitude);
    const parsedLongitude =
      longitude === undefined || longitude === "" ? null : Number.parseFloat(longitude);

    if (
      (parsedLatitude !== null && Number.isNaN(parsedLatitude)) ||
      (parsedLongitude !== null && Number.isNaN(parsedLongitude))
    ) {
      return res.status(400).json({ message: "Invalid map coordinates provided." });
    }

    const reports = await readCollection("reports");
    const users = await readCollection("users");
    const notifications = await readCollection("notifications");

    const userIndex = users.findIndex((user) => user.id === req.user.id);
    if (userIndex === -1) {
      return res.status(404).json({ message: "User account not found." });
    }

    users[userIndex].points += 10;
    if (!users[userIndex].badges.includes("First Report")) {
      users[userIndex].badges.push("First Report");
    }
    if (users[userIndex].points >= 50 && !users[userIndex].badges.includes("Street Guardian")) {
      users[userIndex].badges.push("Street Guardian");
    }

    const report = {
      id: createId("report"),
      ticketNumber: `KC-${Math.floor(100000 + Math.random() * 900000)}`,
      userId: req.user.id,
      issueType,
      description,
      address: address || "GPS tag pending",
      latitude: parsedLatitude,
      longitude: parsedLongitude,
      photoUrl: req.file ? `/uploads/${req.file.filename}` : null,
      status: "Pending",
      estimatedResponseTime: "24-48 hours",
      createdAt: new Date().toISOString(),
    };

    reports.unshift(report);
    addNotification(
      notifications,
      req.user.id,
      `Report received for ${issueType}. Ticket ${report.ticketNumber} is now pending review.`
    );

    await writeCollection("reports", reports);
    await writeCollection("users", users);
    await writeCollection("notifications", notifications);

    res.status(201).json({
      message: "Report submitted successfully.",
      report,
    });
  }
);

app.get("/api/map-data", async (_req, res) => {
  await ensureDataFiles();
  const mapPoints = await readCollection("map_points");
  const reports = await readCollection("reports");

  const reportPoints = reports
    .filter((report) => report.latitude !== null && report.longitude !== null)
    .slice(0, 50)
    .map((report) => ({
      id: report.id,
      type: "report",
      title: report.issueType,
      description: `${report.address || "Location pending"} | ${report.status}`,
      lat: report.latitude,
      lng: report.longitude,
      ticketNumber: report.ticketNumber,
      status: report.status,
    }));

  res.json({
    points: [...mapPoints, ...reportPoints],
  });
});

app.get("/api/dashboard", requireAuth(JWT_SECRET), async (req, res) => {
  await ensureDataFiles();
  const users = await readCollection("users");
  const reports = await readCollection("reports");
  const notifications = await readCollection("notifications");
  const events = await readCollection("events");

  const user = users.find((entry) => entry.id === req.user.id);
  if (!user) {
    return res.status(404).json({ message: "User not found." });
  }

  const userReports = reports.filter((report) => report.userId === user.id).slice(0, 5);
  const userNotifications = notifications
    .filter((entry) => entry.userId === user.id)
    .slice(0, 5);
  const leaderboard = [...users]
    .sort((a, b) => b.points - a.points)
    .slice(0, 5)
    .map((entry) => ({
      name: entry.name,
      city: entry.city,
      points: entry.points,
    }));

  res.json({
    user: sanitizeUser(user),
    points: user.points,
    badges: user.badges,
    reports: userReports,
    notifications: userNotifications,
    events,
    leaderboard,
  });
});

app.use((err, _req, res, _next) => {
  res.status(500).json({
    message: err.message || "Unexpected server error.",
  });
});

ensureDataFiles().then(() => {
  app.listen(PORT, () => {
    console.log(`KachraConnect backend listening on http://localhost:${PORT}`);
  });
});
