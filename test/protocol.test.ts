import { describe, expect, it } from "vitest";
import { FrameParser, MessageType, encodeFrame, formatUuid } from "../src/protocol.js";

/** Deterministic PRNG (mulberry32) so failures are reproducible. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface ExpectedFrame {
  type: number;
  payload: Buffer;
}

function randomFrames(rand: () => number, count: number): ExpectedFrame[] {
  const types = [MessageType.Uuid, MessageType.Audio, MessageType.Hangup, 0x42];
  const frames: ExpectedFrame[] = [];
  for (let i = 0; i < count; i++) {
    const length = Math.floor(rand() * 700); // includes empty payloads
    const payload = Buffer.alloc(length);
    for (let j = 0; j < length; j++) payload[j] = Math.floor(rand() * 256);
    frames.push({ type: types[Math.floor(rand() * types.length)], payload });
  }
  return frames;
}

/** Split a buffer into chunks of random sizes (1..97 bytes). */
function randomChunks(rand: () => number, data: Buffer): Buffer[] {
  const chunks: Buffer[] = [];
  let offset = 0;
  while (offset < data.length) {
    const size = 1 + Math.floor(rand() * 97);
    chunks.push(Buffer.from(data.subarray(offset, offset + size)));
    offset += size;
  }
  return chunks;
}

function expectFramesEqual(
  actual: { type: number; payload: Buffer }[],
  expected: ExpectedFrame[],
) {
  expect(actual.length).toBe(expected.length);
  for (let i = 0; i < expected.length; i++) {
    expect(actual[i].type).toBe(expected[i].type);
    expect(actual[i].payload.equals(expected[i].payload)).toBe(true);
  }
}

describe("FrameParser", () => {
  it("parses frames delivered all in one chunk", () => {
    const expected = randomFrames(mulberry32(1), 10);
    const wire = Buffer.concat(expected.map((f) => encodeFrame(f.type, f.payload)));
    const parser = new FrameParser();
    expectFramesEqual(parser.push(wire), expected);
    expect(parser.pendingBytes).toBe(0);
  });

  it("parses frames delivered one byte at a time", () => {
    const expected = randomFrames(mulberry32(2), 10);
    const wire = Buffer.concat(expected.map((f) => encodeFrame(f.type, f.payload)));
    const parser = new FrameParser();
    const actual: { type: number; payload: Buffer }[] = [];
    for (let i = 0; i < wire.length; i++) {
      actual.push(...parser.push(wire.subarray(i, i + 1)));
    }
    expectFramesEqual(actual, expected);
    expect(parser.pendingBytes).toBe(0);
  });

  it("survives random chunking (property-style, many seeds)", () => {
    for (let seed = 1; seed <= 60; seed++) {
      const rand = mulberry32(seed);
      const expected = randomFrames(rand, 25);
      const wire = Buffer.concat(expected.map((f) => encodeFrame(f.type, f.payload)));
      const parser = new FrameParser();
      const actual: { type: number; payload: Buffer }[] = [];
      for (const chunk of randomChunks(rand, wire)) {
        actual.push(...parser.push(chunk));
      }
      expectFramesEqual(actual, expected);
      expect(parser.pendingBytes).toBe(0);
    }
  });

  it("keeps a partial frame buffered until the rest arrives", () => {
    const frame = encodeFrame(MessageType.Audio, Buffer.alloc(320, 7));
    const parser = new FrameParser();
    expect(parser.push(frame.subarray(0, 100))).toEqual([]);
    expect(parser.pendingBytes).toBe(100);
    const out = parser.push(frame.subarray(100));
    expect(out.length).toBe(1);
    expect(out[0].type).toBe(MessageType.Audio);
    expect(out[0].payload.length).toBe(320);
  });
});

describe("formatUuid", () => {
  it("formats a 16-byte UUID payload", () => {
    const bytes = Buffer.from("00112233445566778899aabbccddeeff", "hex");
    expect(formatUuid(bytes)).toBe("00112233-4455-6677-8899-aabbccddeeff");
  });
});
