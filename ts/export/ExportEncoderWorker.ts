import { StreamingJpegEncoder } from './StreamingJpegEncoder';
import { StreamingPngEncoder } from './StreamingPngEncoder';
import { ExportImageFormat } from './ExportMath';

interface WorkerInitMessage {
    type: 'init';
    format: ExportImageFormat;
    width: number;
    height: number;
    quality: number;
    pxPerMm: number;
    transparent: boolean;
}

interface WorkerStripMessage {
    type: 'strip';
    rgba: ArrayBuffer;
    rows: number;
}

interface WorkerFinishMessage {
    type: 'finish';
}

interface WorkerCancelMessage {
    type: 'cancel';
}

type WorkerInMessage = WorkerInitMessage | WorkerStripMessage | WorkerFinishMessage | WorkerCancelMessage;

const workerSelf = self as unknown as {
    onmessage: ((ev: MessageEvent<WorkerInMessage>) => void) | null;
    postMessage(message: unknown, transfer?: Transferable[]): void;
};

let encoder: StreamingPngEncoder | StreamingJpegEncoder | null = null;
let cancelled = false;

function emitChunk(chunk: Uint8Array): void {
    if (cancelled || chunk.length === 0) return;
    const copy = chunk.byteOffset === 0 && chunk.byteLength === chunk.buffer.byteLength
        ? chunk
        : chunk.slice();
    workerSelf.postMessage({ type: 'chunk', buffer: copy.buffer }, [copy.buffer]);
}

workerSelf.onmessage = (ev: MessageEvent<WorkerInMessage>) => {
    const msg = ev.data;
    if (!msg) return;

    try {
        if (msg.type === 'cancel') {
            cancelled = true;
            encoder = null;
            return;
        }

        if (msg.type === 'init') {
            cancelled = false;
            if (msg.format === 'png') {
                encoder = new StreamingPngEncoder({
                    width: msg.width,
                    height: msg.height,
                    pxPerMm: msg.pxPerMm,
                    transparent: msg.transparent,
                    level: 3,
                    onChunk: emitChunk,
                });
            } else {
                encoder = new StreamingJpegEncoder({
                    width: msg.width,
                    height: msg.height,
                    quality: msg.quality,
                    pxPerMm: msg.pxPerMm,
                    onChunk: emitChunk,
                });
            }
            workerSelf.postMessage({ type: 'ready' });
            return;
        }

        if (msg.type === 'strip') {
            if (cancelled || !encoder) return;
            encoder.pushStrip(new Uint8Array(msg.rgba), msg.rows);
            workerSelf.postMessage({ type: 'ack' });
            return;
        }

        if (msg.type === 'finish') {
            if (cancelled || !encoder) return;
            encoder.finish();
            encoder = null;
            workerSelf.postMessage({ type: 'done' });
        }
    } catch (err) {
        encoder = null;
        workerSelf.postMessage({
            type: 'error',
            message: err instanceof Error ? err.message : String(err),
        });
    }
};
