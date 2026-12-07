import net from "node:net";
import { pathToFileURL } from "node:url";
import { FrameParser, MessageType, encodeFrame, formatUuid } from "./protocol.js";
import {
  DEFAULT_FIXED_AUDIO_REPEAT,
  FRAME_MS,
  buildFixedAudio,
  splitIntoFrames,
} from "./fixedAudio.js";

export interface Logger {
  info: (msg: string) => void;
  error: (msg: string) => void;
}

const defaultLogger: Logger = {
  info: (msg) => console.log(`[audiosocket] ${msg}`),
  error: (msg) => console.error(`[audiosocket] ${msg}`),
};

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Send PCM to the peer paced at real time: one 20 ms frame every 20 ms.
 * Resolves when all frames are written (or the socket closes).
 */
async function sendPacedAudio(
  socket: net.Socket,
  pcm: Buffer,
  log: Logger,
): Promise<void> {
  const frames = splitIntoFrames(pcm);
  for (const frame of frames) {
    if (socket.destroyed || !socket.writable) {
      log.info("fixed audio sending aborted: socket closed");
      return;
    }
    socket.write(encodeFrame(MessageType.Audio, frame));
    await sleep(FRAME_MS);
  }
  log.info(`fixed audio sent: ${pcm.length} bytes in ${frames.length} frames`);
}

export function createAudioSocketServer(
  log: Logger = defaultLogger,
  fixedAudioRepeat: number = DEFAULT_FIXED_AUDIO_REPEAT,
): net.Server {
  const fixedAudio = buildFixedAudio(fixedAudioRepeat);

  return net.createServer((socket) => {
    const remote = `${socket.remoteAddress}:${socket.remotePort}`;
    const parser = new FrameParser();
    let uuid: string | null = null;
    let audioBytesReceived = 0;
    let fixedAudioStarted = false;

    log.info(`connected: ${remote}`);

    socket.on("data", (chunk: Buffer) => {
      let frames;
      try {
        frames = parser.push(chunk);
      } catch (err) {
        log.error(`frame parse error from ${remote}: ${String(err)}`);
        socket.destroy();
        return;
      }

      for (const frame of frames) {
        switch (frame.type) {
          case MessageType.Uuid: {
            uuid = formatUuid(frame.payload);
            log.info(`uuid: ${uuid} (from ${remote})`);
            // Stage 1 behaviour: answer with the fixed audio once we know
            // the call UUID, then keep receiving the caller's audio.
            if (!fixedAudioStarted) {
              fixedAudioStarted = true;
              void sendPacedAudio(socket, fixedAudio, log);
            }
            break;
          }
          case MessageType.Audio: {
            audioBytesReceived += frame.payload.length;
            break;
          }
          case MessageType.Hangup: {
            log.info(
              `hangup: uuid=${uuid ?? "unknown"} audioBytesReceived=${audioBytesReceived}`,
            );
            socket.end();
            break;
          }
          default: {
            log.info(`unknown frame type 0x${frame.type.toString(16)} from ${remote}`);
            break;
          }
        }
      }
    });

    socket.on("close", () => {
      log.info(
        `disconnected: ${remote} uuid=${uuid ?? "unknown"} audioBytesReceived=${audioBytesReceived}`,
      );
    });
    socket.on("error", (err) => {
      log.error(`socket error from ${remote}: ${err.message}`);
    });
  });
}

function main(): void {
  const port = Number(process.env.AUDIOSOCKET_PORT ?? 9092);
  const host = process.env.AUDIOSOCKET_HOST ?? "0.0.0.0";
  const repeat = Number(process.env.FIXED_AUDIO_REPEAT ?? DEFAULT_FIXED_AUDIO_REPEAT);
  const server = createAudioSocketServer(defaultLogger, repeat);
  server.listen(port, host, () => {
    defaultLogger.info(`listening on ${host}:${port} (fixed audio repeat=${repeat})`);
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
