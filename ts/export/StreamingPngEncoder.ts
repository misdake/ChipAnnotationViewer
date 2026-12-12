import { validateExportDimensions } from './ExportMath';
import { Zlib } from 'fflate';

const PNG_SIGNATURE = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

const CRC_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) {
            c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
        }
        table[n] = c >>> 0;
    }
    return table;
})();

function crc32(typeBytes: Uint8Array, data: Uint8Array): number {
    let c = 0xffffffff;
    for (let i = 0; i < typeBytes.length; i++) {
        c = CRC_TABLE[(c ^ typeBytes[i]) & 0xff] ^ (c >>> 8);
    }
    for (let i = 0; i < data.length; i++) {
        c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(type: string, data: Uint8Array): Uint8Array {
    const chunk = new Uint8Array(12 + data.length);
    const view = new DataView(chunk.buffer, chunk.byteOffset, chunk.byteLength);
    view.setUint32(0, data.length >>> 0, false);
    const typeBytes = chunk.subarray(4, 8);
    for (let i = 0; i < 4; i++) {
        typeBytes[i] = type.charCodeAt(i);
    }
    chunk.set(data, 8);
    view.setUint32(8 + data.length, crc32(typeBytes, data), false);
    return chunk;
}

export interface StreamingPngEncoderOptions {
    readonly width: number;
    readonly height: number;
    readonly pxPerMm?: number;
    readonly transparent?: boolean;
    readonly level?: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
    readonly onChunk: (chunk: Uint8Array) => void;
}

/**
 * Streams RGBA image strips into PNG chunks via Sub row filtering and fflate Zlib.
 */
export class StreamingPngEncoder {
    private readonly width: number;
    private readonly height: number;
    private readonly transparent: boolean;
    private readonly bpp: number;
    private readonly rowBuffer: Uint8Array;
    private readonly onChunk: (chunk: Uint8Array) => void;
    private readonly zlib: Zlib;
    private rowsWritten: number = 0;
    private finished: boolean = false;

    public constructor(options: StreamingPngEncoderOptions) {
        validateExportDimensions(options.width, options.height);
        this.width = options.width;
        this.height = options.height;
        this.transparent = !!options.transparent;
        this.bpp = this.transparent ? 4 : 3;
        this.rowBuffer = new Uint8Array(1 + this.width * this.bpp);
        this.onChunk = options.onChunk;

        this.zlib = new Zlib({ level: options.level ?? 3 }, (chunk) => {
            if (chunk && chunk.length > 0) {
                this.onChunk(makePngChunk('IDAT', chunk));
            }
        });

        this.writeHeader(options.pxPerMm);
    }

    private writeHeader(pxPerMm?: number): void {
        this.onChunk(PNG_SIGNATURE.slice());

        const ihdr = new Uint8Array(13);
        const ihdrView = new DataView(ihdr.buffer);
        ihdrView.setUint32(0, this.width >>> 0, false);
        ihdrView.setUint32(4, this.height >>> 0, false);
        ihdr[8] = 8; // 8 bits per channel
        ihdr[9] = this.transparent ? 6 : 2; // RGBA (6) or RGB (2)
        ihdr[10] = 0;
        ihdr[11] = 0;
        ihdr[12] = 0;
        this.onChunk(makePngChunk('IHDR', ihdr));

        if (pxPerMm && Number.isFinite(pxPerMm) && pxPerMm > 0) {
            const ppm = Math.max(1, Math.min(0x7fffffff, Math.round(pxPerMm * 1000)));
            const phys = new Uint8Array(9);
            const physView = new DataView(phys.buffer);
            physView.setUint32(0, ppm >>> 0, false);
            physView.setUint32(4, ppm >>> 0, false);
            phys[8] = 1; // meter
            this.onChunk(makePngChunk('pHYs', phys));
        }
    }

    public pushStrip(rgba: Uint8Array, rows: number): void {
        if (this.finished) throw new Error('StreamingPngEncoder already finished');

        const rowBytes = this.width * 4;
        const safeRows = Math.min(Math.max(0, Math.floor(rows)), this.height - this.rowsWritten);
        if (rgba.length < safeRows * rowBytes) {
            throw new Error(`Expected at least ${safeRows * rowBytes} RGBA bytes, got ${rgba.length}`);
        }

        const bpp = this.bpp;
        const out = this.rowBuffer;
        const width = this.width;

        for (let r = 0; r < safeRows; r++) {
            const srcBase = r * rowBytes;
            // Use PNG Sub filter (type 1) to reduce file size with minimal CPU cost.
            out[0] = 1;
            let prev0 = 0;
            let prev1 = 0;
            let prev2 = 0;
            let prev3 = 0;
            if (bpp === 4) {
                for (let x = 0; x < width; x++) {
                    const si = srcBase + x * 4;
                    const di = 1 + x * 4;
                    const c0 = rgba[si];
                    const c1 = rgba[si + 1];
                    const c2 = rgba[si + 2];
                    const c3 = rgba[si + 3];
                    out[di] = (c0 - prev0) & 0xff;
                    out[di + 1] = (c1 - prev1) & 0xff;
                    out[di + 2] = (c2 - prev2) & 0xff;
                    out[di + 3] = (c3 - prev3) & 0xff;
                    prev0 = c0;
                    prev1 = c1;
                    prev2 = c2;
                    prev3 = c3;
                }
            } else {
                for (let x = 0; x < width; x++) {
                    const si = srcBase + x * 4;
                    const di = 1 + x * 3;
                    const c0 = rgba[si];
                    const c1 = rgba[si + 1];
                    const c2 = rgba[si + 2];
                    out[di] = (c0 - prev0) & 0xff;
                    out[di + 1] = (c1 - prev1) & 0xff;
                    out[di + 2] = (c2 - prev2) & 0xff;
                    prev0 = c0;
                    prev1 = c1;
                    prev2 = c2;
                }
            }
            this.zlib.push(out, false);
            this.rowsWritten++;
        }
    }

    public finish(): void {
        if (this.finished) return;
        this.finished = true;
        if (this.rowsWritten !== this.height) {
            throw new Error(`PNG height mismatch: wrote ${this.rowsWritten} of ${this.height} rows`);
        }
        this.zlib.push(new Uint8Array(0), true);
        this.onChunk(makePngChunk('IEND', new Uint8Array(0)));
    }
}
