import { describe, expect, it } from "vitest";
import {
  DEFAULT_FIXED_AUDIO_REPEAT,
  FRAME_BYTES,
  buildFixedAudio,
  splitIntoFrames,
} from "../src/fixedAudio.js";

/** One pattern = 880 Hz 200 ms + 100 ms silence + 660 Hz 200 ms + 100 ms silence = 600 ms. */
const PATTERN_BYTES = 8000 * 0.6 * 2;

describe("buildFixedAudio", () => {
  it("is a whole number of 20 ms frames", () => {
    for (const repeat of [1, 2, DEFAULT_FIXED_AUDIO_REPEAT]) {
      const pcm = buildFixedAudio(repeat);
      expect(pcm.length % FRAME_BYTES).toBe(0);
      expect(splitIntoFrames(pcm).every((f) => f.length === FRAME_BYTES)).toBe(true);
    }
  });

  it("repeats the 0.6 s beep pattern the requested number of times", () => {
    expect(buildFixedAudio(1).length).toBe(PATTERN_BYTES);
    expect(buildFixedAudio(3).length).toBe(PATTERN_BYTES * 3);
    expect(buildFixedAudio().length).toBe(PATTERN_BYTES * DEFAULT_FIXED_AUDIO_REPEAT);
    const one = buildFixedAudio(1);
    const three = buildFixedAudio(3);
    expect(three.subarray(PATTERN_BYTES * 2).equals(one)).toBe(true);
  });

  it("rejects a non-positive repeat count", () => {
    expect(() => buildFixedAudio(0)).toThrow(RangeError);
    expect(() => buildFixedAudio(1.5)).toThrow(RangeError);
  });
});
