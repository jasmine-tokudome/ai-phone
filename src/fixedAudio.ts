/**
 * Fixed reply audio for stage 1 (no TTS yet).
 *
 * Generates a short, clearly audible pattern in memory:
 * 880 Hz beep -> silence -> 660 Hz beep -> silence,
 * as signed 16-bit little-endian PCM at 8 kHz mono (telephone format).
 */

export const SAMPLE_RATE = 8000;
/** 20 ms of 8 kHz 16-bit mono audio = 160 samples = 320 bytes. */
export const FRAME_MS = 20;
export const FRAME_BYTES = (SAMPLE_RATE / 1000) * FRAME_MS * 2;

function tone(freqHz: number, ms: number, amplitude = 0.35): Buffer {
  const samples = Math.round((SAMPLE_RATE * ms) / 1000);
  const buf = Buffer.alloc(samples * 2);
  for (let i = 0; i < samples; i++) {
    const t = i / SAMPLE_RATE;
    // Small fade in/out avoids clicks at segment boundaries.
    const envelope = Math.min(1, Math.min(i, samples - i) / (SAMPLE_RATE * 0.01));
    const value = Math.round(Math.sin(2 * Math.PI * freqHz * t) * 32767 * amplitude * envelope);
    buf.writeInt16LE(value, i * 2);
  }
  return buf;
}

function silence(ms: number): Buffer {
  return Buffer.alloc(Math.round((SAMPLE_RATE * ms) / 1000) * 2);
}

/** The full fixed message, padded to a whole number of 20 ms frames. */
export function buildFixedAudio(): Buffer {
  const body = Buffer.concat([tone(880, 200), silence(100), tone(660, 200), silence(100)]);
  const remainder = body.length % FRAME_BYTES;
  return remainder === 0 ? body : Buffer.concat([body, silence(((FRAME_BYTES - remainder) / 2 / SAMPLE_RATE) * 1000)]);
}

/** Split PCM into 20 ms (320-byte) frames for paced sending. */
export function splitIntoFrames(pcm: Buffer): Buffer[] {
  const frames: Buffer[] = [];
  for (let offset = 0; offset < pcm.length; offset += FRAME_BYTES) {
    frames.push(Buffer.from(pcm.subarray(offset, offset + FRAME_BYTES)));
  }
  return frames;
}
