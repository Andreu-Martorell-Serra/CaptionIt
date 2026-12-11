import express from "express";
import { Client } from "pg";

const PORT = Number(process.env.PORT || 3001);
const PG_HOST = process.env.PGHOST || "db";
const PG_PORT = process.env.PGPORT || 5432;
const PG_DB = process.env.PGDATABASE || "postgres";
const PG_USER = process.env.PGUSER || "postgres";
const PG_PASSWORD = process.env.PGPASSWORD;
const PG_CHANNEL = process.env.PG_CHANNEL || "messages_changes";
const KEEPALIVE_INTERVAL_MS = 25_000;

if (!/^[a-z_][a-z0-9_]*$/.test(PG_CHANNEL)) {
  throw new Error("PG_CHANNEL must be a valid PostgreSQL channel name.");
}

const clients = new Set();
let clientIdSeq = 0;

function addClient(res) {
  const id = ++clientIdSeq;
  const client = { id, res };
  clients.add(client);
  return client;
}

function removeClient(client) {
  clients.delete(client);
}

function broadcast(eventName, data) {
  const chunk = `event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const client of clients) {
    client.res.write(chunk);
    if (typeof client.res.flush === "function") client.res.flush();
  }
}

async function createListenerClient() {
  const pg = new Client({
    host: PG_HOST,
    port: PG_PORT,
    database: PG_DB,
    user: PG_USER,
    password: PG_PASSWORD,
  });

  pg.on("error", (err) => {
    console.error("connection error:", err.message);
    if (pgClient === pg) pgClient = null;
    scheduleListenerReconnect();
  });

  pg.on("notification", (msg) => {
    if (msg.channel !== PG_CHANNEL) return;

    let payload;
    try {
      payload = JSON.parse(msg.payload);
    } catch {
      console.error("could not parse notification payload:", msg.payload);
      return;
    }

    const eventName = payload.table;
    console.log(`Change detected in table: ${eventName}`);
    broadcast(eventName, payload);
  });

  await pg.connect();
  await pg.query(`LISTEN ${PG_CHANNEL}`);
  console.log(`listening on channel "${PG_CHANNEL}"`);
  return pg;
}

let pgClient = null;
let writerClient = null;
let listenerReconnectTimer = null;
let writerReconnectTimer = null;

function scheduleListenerReconnect() {
  if (listenerReconnectTimer) return;
  listenerReconnectTimer = setTimeout(() => {
    listenerReconnectTimer = null;
    reconnect();
  }, 5_000);
}

function scheduleWriterReconnect() {
  if (writerReconnectTimer) return;
  writerReconnectTimer = setTimeout(() => {
    writerReconnectTimer = null;
    connectWriter();
  }, 5_000);
}

async function reconnect() {
  try {
    if (pgClient) {
      const currentClient = pgClient;
      pgClient = null;
      currentClient.removeAllListeners();
      try {
        await currentClient.end();
      } catch (err) {
        console.error("postgres listener shutdown failed:", err.message);
      }
    }
    pgClient = await createListenerClient();
  } catch (err) {
    console.error("postgres reconnect failed:", err.message, " retrying in 5s");
    scheduleListenerReconnect();
  }
}

async function connectWriter() {
  const client = new Client({
    host: PG_HOST,
    port: PG_PORT,
    database: PG_DB,
    user: PG_USER,
    password: PG_PASSWORD,
  });
  client.on("error", (err) => {
    console.error("writer database connection error:", err.message);
    if (writerClient !== client) return;
    writerClient = null;
    scheduleWriterReconnect();
  });

  try {
    await client.connect();
    writerClient = client;
    console.log("writer DB client connected");
  } catch (err) {
    console.error("writer client connect failed:", err.message || err);
    scheduleWriterReconnect();
  }
}

const app = express();

app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

app.use(express.json({ limit: "16kb" }));

app.get("/events", (req, res) => {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();
  res.write(":" + " ".repeat(2048) + "\n\n");
  if (typeof res.flush === "function") res.flush();

  const client = addClient(res);
  console.log(`client ${client.id} connected (total: ${clients.size})`);

  res.write(`event: connected\ndata: ${JSON.stringify({ clientId: client.id, clients: clients.size })}\n\n`);
  if (typeof res.flush === "function") res.flush();

  const keepalive = setInterval(() => {
    res.write(": keepalive\n\n");
    if (typeof res.flush === "function") res.flush();
  }, KEEPALIVE_INTERVAL_MS);

  res.on("close", () => {
    clearInterval(keepalive);
    removeClient(client);
    console.log(`client ${client.id} disconnected (total: ${clients.size})`);
  });
});

app.get("/health", (req, res) => {
  const ready = Boolean(pgClient && writerClient);
  res.status(ready ? 200 : 503).json({ status: ready ? "ok" : "unavailable", clients: clients.size });
});

app.post("/broadcast", (req, res) => {
  const { event, data } = req.body || {};
  if (event !== "start" || !data || !/^\d+$/.test(String(data.roomId || ""))) {
    return res.status(400).json({ error: "event must be start and include a valid roomId" });
  }
  try {
    broadcast(event, data);
    return res.json({ ok: true });
  } catch (err) {
    console.error("broadcast error", err);
    return res.status(500).json({ error: "broadcast failed" });
  }
});

app.post("/answers", async (req, res) => {
  const { content, round_id, user_id } = req.body || {};
  const roundId = Number(round_id);
  const userId = Number(user_id);
  if (typeof content !== "string" || !content.trim() || content.length > 255 ||
      !Number.isSafeInteger(roundId) || roundId < 1 ||
      !Number.isSafeInteger(userId) || userId < 1) {
    return res.status(400).json({ error: "content, round_id, or user_id is invalid" });
  }
  try {
    if (!writerClient) throw new Error("Database writer is unavailable.");
    const result = await writerClient.query(
      'INSERT INTO answers (content, round_id, user_id) VALUES ($1, $2, $3) RETURNING *',
      [content.trim(), roundId, userId]
    );
    return res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error("insert answer error", err.message || err);
    return res.status(500).json({ error: "insert answer failed" });
  }
});

app.post("/votes", async (req, res) => {
  const { answer_id, user_id } = req.body || {};
  const answerId = Number(answer_id);
  const userId = Number(user_id);
  if (!Number.isSafeInteger(answerId) || answerId < 1 ||
      !Number.isSafeInteger(userId) || userId < 1) {
    return res.status(400).json({ error: "answer_id or user_id is invalid" });
  }
  try {
    if (!writerClient) throw new Error("Database writer is unavailable.");
    const result = await writerClient.query(
      'INSERT INTO votes (answer_id, user_id) VALUES ($1, $2) RETURNING *',
      [answerId, userId]
    );
    return res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error("insert vote error", err.message || err);
    return res.status(500).json({ error: "insert vote failed" });
  }
});

(async () => {
  await reconnect();
  await connectWriter();
  app.listen(PORT, () => {
    console.log(`Stream endpoint: http://localhost:${PORT}/events`);
    console.log(`Health endpoint: http://localhost:${PORT}/health`);
  });
})();
