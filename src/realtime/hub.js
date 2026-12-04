/**
 * SSE hub in-memory.
 * - Kênh theo userId và kênh đặt tên (vd "staff").
 * - Giới hạn số kết nối mỗi user, heartbeat, dọn khi đóng.
 * - Lưu trong bộ nhớ: chạy nhiều instance cần giải pháp khác.
 */

const clients = new Map(); // clientId -> { res, userId, channels, timer }
const userCounts = new Map();
let nextId = 1;

const MAX_PER_USER = 4;
const HEARTBEAT_MS = 25 * 1000;

const makeId = () => String(nextId++);

const write = (res, { event, data }) => {
  try {
    if (event) res.write(`event: ${event}\n`);
    res.write(`data: ${JSON.stringify(data == null ? {} : data)}\n\n`);
    if (typeof res.flush === 'function') res.flush();
    return true;
  } catch (error) {
    return false;
  }
};

const removeClient = (clientId) => {
  const client = clients.get(clientId);
  if (!client) return;
  clients.delete(clientId);
  clearInterval(client.timer);
  const count = (userCounts.get(client.userId) || 1) - 1;
  if (count <= 0) userCounts.delete(client.userId);
  else userCounts.set(client.userId, count);
  try { client.res.end(); } catch (e) {}
};

const addClient = ({ userId, res, channels = [] }) => {
  const uid = String(userId);
  const count = userCounts.get(uid) || 0;
  if (count >= MAX_PER_USER) {
    // drop oldest connection for this user
    for (const [id, c] of clients.entries()) {
      if (c.userId === uid) { removeClient(id); break; }
    }
  }

  const id = makeId();
  const client = { id, userId: uid, res, channels: new Set([`user:${uid}`, ...channels]) };
  client.timer = setInterval(() => {
    if (!write(res, { event: 'ping', data: { t: Date.now() } })) removeClient(id);
  }, HEARTBEAT_MS);

  clients.set(id, client);
  userCounts.set(uid, (userCounts.get(uid) || 0) + 1);

  res.on('close', () => removeClient(id));
  res.on('error', () => removeClient(id));

  write(res, { event: 'ready', data: { ok: true } });
  return id;
};

const sendToUser = (userId, event, data) => {
  const channel = `user:${String(userId)}`;
  let sent = 0;
  for (const [id, client] of clients.entries()) {
    if (!client.channels.has(channel)) continue;
    if (!write(client.res, { event, data })) removeClient(id);
    else sent += 1;
  }
  return sent;
};

const sendToChannel = (channelName, event, data) => {
  const channel = String(channelName);
  let sent = 0;
  for (const [id, client] of clients.entries()) {
    if (!client.channels.has(channel)) continue;
    if (!write(client.res, { event, data })) removeClient(id);
    else sent += 1;
  }
  return sent;
};

const subscribe = (clientId, channelName) => {
  const client = clients.get(clientId);
  if (client) client.channels.add(String(channelName));
};

const stats = () => ({ clients: clients.size, users: userCounts.size });

module.exports = {
  addClient,
  removeClient,
  sendToUser,
  sendToChannel,
  subscribe,
  stats,
};
