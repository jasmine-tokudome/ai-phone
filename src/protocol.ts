/**
 * AudioSocket protocol framing.
 *
 * Wire format (Asterisk AudioSocket):
 *   1 byte  : message type
 *   2 bytes : payload length, big-endian unsigned 16-bit
 *   N bytes : payload
 *
 * Types used in v1:
 *   0x00 hangup / terminate
 *   0x01 UUID (16-byte binary UUID sent by Asterisk at connect time)
 *   0x10 audio (signed 16-bit little-endian PCM, 8 kHz mono from Asterisk)
 */

export const MessageType = {
  Hangup: 0x00,
  Uuid: 0x01,
  Audio: 0x10,
} as const;

export type MessageTypeValue = (typeof MessageType)[keyof typeof MessageType];

export interface AudioSocketFrame {
  type: number;
  payload: Buffer;
}

export const HEADER_BYTES = 3;

/** Serialize one frame. Payload must fit in a 16-bit length field. */
export function encodeFrame(type: number, payload: Buffer): Buffer {
  if (payload.length > 0xffff) {
    throw new Error(`payload too large for AudioSocket frame: ${payload.length}`);
  }
  const header = Buffer.alloc(HEADER_BYTES);
  header.writeUInt8(type, 0);
  header.writeUInt16BE(payload.length, 1);
  return Buffer.concat([header, payload]);
}

/**
 * Incremental frame parser. TCP may deliver a frame split across many
 * chunks, or several frames glued into one chunk; push() accepts any
 * chunking and returns only complete frames, keeping the remainder
 * buffered for the next push().
 */
export class FrameParser {
  private buffer: Buffer = Buffer.alloc(0);

  push(chunk: Buffer): AudioSocketFrame[] {
    this.buffer = this.buffer.length === 0 ? chunk : Buffer.concat([this.buffer, chunk]);
    const frames: AudioSocketFrame[] = [];

    for (;;) {
      if (this.buffer.length < HEADER_BYTES) break;
      const payloadLength = this.buffer.readUInt16BE(1);
      const frameLength = HEADER_BYTES + payloadLength;
      if (this.buffer.length < frameLength) break;

      const type = this.buffer.readUInt8(0);
      // Copy the payload so callers are not aliased to the internal buffer.
      const payload = Buffer.from(this.buffer.subarray(HEADER_BYTES, frameLength));
      frames.push({ type, payload });
      this.buffer = this.buffer.subarray(frameLength);
    }
    return frames;
  }

  /** Bytes currently buffered (incomplete frame data). */
  get pendingBytes(): number {
    return this.buffer.length;
  }
}

/** Format a 16-byte binary UUID payload the way Asterisk sends it. */
export function formatUuid(payload: Buffer): string {
  if (payload.length !== 16) {
    return `0x${payload.toString("hex")}`;
  }
  const hex = payload.toString("hex");
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20, 32),
  ].join("-");
}
