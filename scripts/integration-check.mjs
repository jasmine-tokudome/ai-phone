/**
 * Integration check with a fake AudioSocket client.
 *
 * Starts the compiled server (dist/server.js) on a test port, connects over
 * TCP, sends a UUID frame and audio frames (in awkward chunk sizes), and
 * asserts that fixed-audio frames (type 0x10) come back and that the server
 * keeps accepting audio afterwards. Exits non-zero on failure.
 *
 * Usage: npm run integration
 */
import { spawn } from "node:child_process";
import net from "node:net";
import { randomUUID } from "node:crypto";

const PORT = 19092;
const HOST = "127.0.0.1";

function encodeFrame(type, payload) {
  const header = Buffer.alloc(3);
  header.writeUInt8(type, 0);
  header.writeUInt16BE(payload.length, 1);
  return Buffer.concat([header, payload]);
}

function uuidToBytes(uuid) {
  return Buffer.from(uuid.replaceAll("-", ""), "hex");
}

function parseFrames(buffer) {
  const frames = [];
  let rest = buffer;
  while (rest.length >= 3) {
    const len = rest.readUInt16BE(1);
    if (rest.length < 3 + len) break;
    frames.push({ type: rest.readUInt8(0), payload: rest.subarray(3, 3 + len) });
    rest = rest.subarray(3 + len);
  }
  return { frames, rest };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function fail(msg) {
  console.error(`INTEGRATION FAIL: ${msg}`);
  process.exitCode = 1;
}

const server = spawn("node", ["dist/server.js"], {
  env: { ...process.env, AUDIOSOCKET_PORT: String(PORT), AUDIOSOCKET_HOST: HOST },
  stdio: ["ignore", "pipe", "pipe"],
});
server.stdout.on("data", (d) => process.stdout.write(`[server] ${d}`));
server.stderr.on("data", (d) => process.stderr.write(`[server] ${d}`));

try {
  // Wait for the server to accept connections.
  let socket;
  for (let attempt = 0; attempt < 50; attempt++) {
    try {
      socket = await new Promise((resolve, reject) => {
        const s = net.createConnection(PORT, HOST);
        s.once("connect", () => resolve(s));
        s.once("error", reject);
      });
      break;
    } catch {
      await sleep(100);
    }
  }
  if (!socket) throw new Error("server did not start listening");

  const received = [];
  let buffer = Buffer.alloc(0);
  socket.on("data", (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
    const parsed = parseFrames(buffer);
    buffer = Buffer.from(parsed.rest);
    received.push(...parsed.frames);
  });

  // Send UUID frame split into two writes, then 5 audio frames glued together.
  const uuidFrame = encodeFrame(0x01, uuidToBytes(randomUUID()));
  socket.write(uuidFrame.subarray(0, 5));
  await sleep(30);
  socket.write(uuidFrame.subarray(5));

  const audioChunk = Buffer.concat(
    Array.from({ length: 5 }, () => encodeFrame(0x10, Buffer.alloc(320, 3))),
  );
  socket.write(audioChunk);

  // Fixed audio is ~600 ms of 20 ms frames; wait for at least 10 frames.
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    const audioFrames = received.filter((f) => f.type === 0x10);
    if (audioFrames.length >= 10) break;
    await sleep(50);
  }
  const audioFrames = received.filter((f) => f.type === 0x10);
  if (audioFrames.length < 10) {
    fail(`expected >=10 fixed-audio frames back, got ${audioFrames.length}`);
  } else if (!audioFrames.every((f) => f.payload.length === 320)) {
    fail("fixed-audio frames are not all 320 bytes (20 ms @ 8 kHz 16-bit)");
  } else {
    console.log(`OK: received ${audioFrames.length} fixed-audio frames of 320 bytes`);
  }

  // Server must still accept audio after sending its fixed audio.
  socket.write(encodeFrame(0x10, Buffer.alloc(320, 9)));
  await sleep(100);
  if (socket.destroyed) fail("socket closed unexpectedly after fixed audio");

  socket.write(encodeFrame(0x00, Buffer.alloc(0))); // hangup
  await sleep(100);
  socket.end();
  console.log("OK: integration check finished");
} catch (err) {
  fail(String(err));
} finally {
  server.kill("SIGTERM");
}
