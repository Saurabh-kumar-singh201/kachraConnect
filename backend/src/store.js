const fs = require("fs/promises");
const path = require("path");
const mysql = require("mysql2/promise");

const dataDir = path.join(__dirname, "..", "data");

const defaultData = {
  users: [],
  reports: [],
  newsletter: [],
  notifications: [],
  map_points: [
    {
      id: "point-1",
      type: "dustbin",
      title: "Sector 62 Bin Hub",
      description: "Dry/Wet segregation | 6am - 10pm",
      lat: 28.6289,
      lng: 77.3649,
    },
    {
      id: "point-2",
      type: "recycling",
      title: "Alpha 1 Recycling Centre",
      description: "Paper, plastic, glass | 9am - 7pm",
      lat: 28.4746,
      lng: 77.503,
    },
    {
      id: "point-3",
      type: "collection",
      title: "Community Collection Point",
      description: "Organic drop-off | Daily pickup",
      lat: 28.5672,
      lng: 77.3218,
    },
  ],
  events: [
    {
      id: "event-1",
      name: "Yamuna Cleanup Drive",
      location: "Kalindi Kunj",
      date: "12 Apr 2026",
    },
    {
      id: "event-2",
      name: "Composting Workshop",
      location: "Greater Noida West",
      date: "18 Apr 2026",
    },
    {
      id: "event-3",
      name: "Earth Day Segregation Session",
      location: "Noida Sector 18",
      date: "22 Apr 2026",
    },
  ],
};

let pool;

function getDbConfig(includeDatabase = true) {
  const config = {
    host: process.env.DB_HOST || "localhost",
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
  };

  if (includeDatabase) {
    config.database = process.env.DB_NAME || "kachraconnect";
  }

  return config;
}

function getFilePath(name) {
  return path.join(dataDir, `${name}.json`);
}

async function ensureJsonSeedFiles() {
  await fs.mkdir(dataDir, { recursive: true });

  await Promise.all(
    Object.entries(defaultData).map(async ([name, content]) => {
      const filePath = getFilePath(name);
      try {
        await fs.access(filePath);
      } catch {
        await fs.writeFile(filePath, JSON.stringify(content, null, 2));
      }
    })
  );
}

async function readSeedCollection(name) {
  const content = await fs.readFile(getFilePath(name), "utf-8");
  return JSON.parse(content);
}

async function createDatabaseIfNeeded() {
  const connection = await mysql.createConnection(getDbConfig(false));
  const databaseName = process.env.DB_NAME || "kachraconnect";

  try {
    await connection.query(`CREATE DATABASE IF NOT EXISTS \`${databaseName}\``);
  } finally {
    await connection.end();
  }
}

async function getPool() {
  if (!pool) {
    await createDatabaseIfNeeded();
    pool = mysql.createPool(getDbConfig(true));
  }

  return pool;
}

async function createTables() {
  const database = await getPool();

  await database.query(`
    CREATE TABLE IF NOT EXISTS users (
      id VARCHAR(64) PRIMARY KEY,
      name VARCHAR(255) NOT NULL,
      email VARCHAR(255) NOT NULL UNIQUE,
      city VARCHAR(255) NOT NULL,
      password_hash VARCHAR(255) NOT NULL,
      points INT NOT NULL DEFAULT 0,
      badges JSON NOT NULL,
      created_at DATETIME NOT NULL
    )
  `);

  await database.query(`
    CREATE TABLE IF NOT EXISTS reports (
      id VARCHAR(64) PRIMARY KEY,
      ticket_number VARCHAR(32) NOT NULL UNIQUE,
      user_id VARCHAR(64) NOT NULL,
      issue_type VARCHAR(255) NOT NULL,
      description TEXT NOT NULL,
      address TEXT NOT NULL,
      latitude DECIMAL(10, 7) NULL,
      longitude DECIMAL(10, 7) NULL,
      photo_url TEXT NULL,
      status VARCHAR(64) NOT NULL,
      estimated_response_time VARCHAR(64) NOT NULL,
      created_at DATETIME NOT NULL,
      CONSTRAINT fk_reports_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  await ensureColumn(database, "reports", "latitude", "DECIMAL(10, 7) NULL");
  await ensureColumn(database, "reports", "longitude", "DECIMAL(10, 7) NULL");

  await database.query(`
    CREATE TABLE IF NOT EXISTS newsletter (
      id VARCHAR(64) PRIMARY KEY,
      name VARCHAR(255) NOT NULL,
      email VARCHAR(255) NOT NULL,
      city VARCHAR(255) NOT NULL,
      created_at DATETIME NOT NULL
    )
  `);

  await database.query(`
    CREATE TABLE IF NOT EXISTS notifications (
      id VARCHAR(64) PRIMARY KEY,
      user_id VARCHAR(64) NOT NULL,
      message TEXT NOT NULL,
      created_at DATETIME NOT NULL,
      CONSTRAINT fk_notifications_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  await database.query(`
    CREATE TABLE IF NOT EXISTS map_points (
      id VARCHAR(64) PRIMARY KEY,
      type VARCHAR(64) NOT NULL,
      title VARCHAR(255) NOT NULL,
      description TEXT NOT NULL,
      latitude DECIMAL(10, 7) NOT NULL,
      longitude DECIMAL(10, 7) NOT NULL
    )
  `);

  await database.query(`
    CREATE TABLE IF NOT EXISTS events (
      id VARCHAR(64) PRIMARY KEY,
      name VARCHAR(255) NOT NULL,
      location VARCHAR(255) NOT NULL,
      date VARCHAR(64) NOT NULL
    )
  `);
}

async function ensureColumn(database, tableName, columnName, columnDefinition) {
  const databaseName = process.env.DB_NAME || "kachraconnect";
  const [rows] = await database.query(
    `SELECT 1
     FROM information_schema.columns
     WHERE table_schema = ?
       AND table_name = ?
       AND column_name = ?
     LIMIT 1`,
    [databaseName, tableName, columnName]
  );

  if (!rows.length) {
    await database.query(
      `ALTER TABLE \`${tableName}\` ADD COLUMN \`${columnName}\` ${columnDefinition}`
    );
  }
}

async function tableHasRows(tableName) {
  const database = await getPool();
  const [rows] = await database.query(`SELECT COUNT(*) AS total FROM \`${tableName}\``);
  return rows[0].total > 0;
}

function normalizeDate(value) {
  return value ? new Date(value) : new Date();
}

async function importSeedDataIfNeeded() {
  const imports = ["users", "reports", "newsletter", "notifications", "map_points", "events"];

  for (const name of imports) {
    const alreadySeeded = await tableHasRows(name);
    if (alreadySeeded) {
      continue;
    }

    const records = await readSeedCollection(name);
    if (!records.length) {
      continue;
    }

    await writeCollection(name, records);
  }
}

async function ensureDataFiles() {
  await ensureJsonSeedFiles();
  await createTables();
  await importSeedDataIfNeeded();
}

function mapUserRow(row) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    city: row.city,
    passwordHash: row.password_hash,
    points: row.points,
    badges: Array.isArray(row.badges) ? row.badges : JSON.parse(row.badges || "[]"),
    createdAt: new Date(row.created_at).toISOString(),
  };
}

function mapReportRow(row) {
  return {
    id: row.id,
    ticketNumber: row.ticket_number,
    userId: row.user_id,
    issueType: row.issue_type,
    description: row.description,
    address: row.address,
    latitude: row.latitude === null ? null : Number(row.latitude),
    longitude: row.longitude === null ? null : Number(row.longitude),
    photoUrl: row.photo_url,
    status: row.status,
    estimatedResponseTime: row.estimated_response_time,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

function mapPointRow(row) {
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    description: row.description,
    lat: Number(row.latitude),
    lng: Number(row.longitude),
  };
}

function mapNewsletterRow(row) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    city: row.city,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

function mapNotificationRow(row) {
  return {
    id: row.id,
    userId: row.user_id,
    message: row.message,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

function mapEventRow(row) {
  return {
    id: row.id,
    name: row.name,
    location: row.location,
    date: row.date,
  };
}

async function readCollection(name) {
  const database = await getPool();

  switch (name) {
    case "users": {
      const [rows] = await database.query("SELECT * FROM users ORDER BY created_at ASC");
      return rows.map(mapUserRow);
    }
    case "reports": {
      const [rows] = await database.query("SELECT * FROM reports ORDER BY created_at DESC");
      return rows.map(mapReportRow);
    }
    case "newsletter": {
      const [rows] = await database.query("SELECT * FROM newsletter ORDER BY created_at DESC");
      return rows.map(mapNewsletterRow);
    }
    case "notifications": {
      const [rows] = await database.query("SELECT * FROM notifications ORDER BY created_at DESC");
      return rows.map(mapNotificationRow);
    }
    case "map_points": {
      const [rows] = await database.query("SELECT * FROM map_points ORDER BY id ASC");
      return rows.map(mapPointRow);
    }
    case "events": {
      const [rows] = await database.query("SELECT * FROM events ORDER BY id ASC");
      return rows.map(mapEventRow);
    }
    default:
      throw new Error(`Unknown collection: ${name}`);
  }
}

async function replaceUsers(database, value) {
  await database.query("DELETE FROM users");
  for (const user of value) {
    await database.query(
      `INSERT INTO users (id, name, email, city, password_hash, points, badges, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        user.id,
        user.name,
        user.email,
        user.city,
        user.passwordHash,
        user.points ?? 0,
        JSON.stringify(user.badges || []),
        normalizeDate(user.createdAt),
      ]
    );
  }
}

async function replaceReports(database, value) {
  await database.query("DELETE FROM reports");
  for (const report of value) {
    await database.query(
      `INSERT INTO reports (
        id, ticket_number, user_id, issue_type, description, address, latitude, longitude,
        photo_url, status, estimated_response_time, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        report.id,
        report.ticketNumber,
        report.userId,
        report.issueType,
        report.description,
        report.address,
        report.latitude ?? null,
        report.longitude ?? null,
        report.photoUrl || null,
        report.status,
        report.estimatedResponseTime,
        normalizeDate(report.createdAt),
      ]
    );
  }
}

async function replaceNewsletter(database, value) {
  await database.query("DELETE FROM newsletter");
  for (const item of value) {
    await database.query(
      "INSERT INTO newsletter (id, name, email, city, created_at) VALUES (?, ?, ?, ?, ?)",
      [item.id, item.name, item.email, item.city, normalizeDate(item.createdAt)]
    );
  }
}

async function replaceNotifications(database, value) {
  await database.query("DELETE FROM notifications");
  for (const item of value) {
    await database.query(
      "INSERT INTO notifications (id, user_id, message, created_at) VALUES (?, ?, ?, ?)",
      [item.id, item.userId, item.message, normalizeDate(item.createdAt)]
    );
  }
}

async function replaceEvents(database, value) {
  await database.query("DELETE FROM events");
  for (const item of value) {
    await database.query(
      "INSERT INTO events (id, name, location, date) VALUES (?, ?, ?, ?)",
      [item.id, item.name, item.location, item.date]
    );
  }
}

async function replaceMapPoints(database, value) {
  await database.query("DELETE FROM map_points");
  for (const item of value) {
    await database.query(
      `INSERT INTO map_points (id, type, title, description, latitude, longitude)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [item.id, item.type, item.title, item.description, item.lat, item.lng]
    );
  }
}

async function writeCollection(name, value) {
  const database = await getPool();
  const connection = await database.getConnection();

  try {
    await connection.beginTransaction();
    await connection.query("SET FOREIGN_KEY_CHECKS = 0");

    switch (name) {
      case "users":
        await replaceUsers(connection, value);
        break;
      case "reports":
        await replaceReports(connection, value);
        break;
      case "newsletter":
        await replaceNewsletter(connection, value);
        break;
      case "notifications":
        await replaceNotifications(connection, value);
        break;
      case "map_points":
        await replaceMapPoints(connection, value);
        break;
      case "events":
        await replaceEvents(connection, value);
        break;
      default:
        throw new Error(`Unknown collection: ${name}`);
    }

    await connection.query("SET FOREIGN_KEY_CHECKS = 1");
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    try {
      await connection.query("SET FOREIGN_KEY_CHECKS = 1");
    } catch {
      // Best-effort cleanup for failed transactions.
    }
    throw error;
  } finally {
    connection.release();
  }
}

function createId(prefix) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

module.exports = {
  ensureDataFiles,
  readCollection,
  writeCollection,
  createId,
};
