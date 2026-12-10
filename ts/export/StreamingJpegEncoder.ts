// Standard ITU-T.81 Annex K quantization tables in natural 8x8 row-major order.
const STD_LUMINANCE_Q = new Uint8Array([
    16, 11, 10, 16, 24, 40, 51, 61,
    12, 12, 14, 19, 26, 58, 60, 55,
    14, 13, 16, 24, 40, 57, 69, 56,
    14, 17, 22, 29, 51, 87, 80, 62,
    18, 22, 37, 56, 68, 109, 103, 77,
    24, 35, 55, 64, 81, 104, 113, 92,
    49, 64, 78, 87, 103, 121, 120, 101,
    72, 92, 95, 98, 112, 100, 103, 99,
]);

const STD_CHROMINANCE_Q = new Uint8Array([
    17, 18, 24, 47, 99, 99, 99, 99,
    18, 21, 26, 66, 99, 99, 99, 99,
    24, 26, 56, 99, 99, 99, 99, 99,
    47, 66, 99, 99, 99, 99, 99, 99,
    99, 99, 99, 99, 99, 99, 99, 99,
    99, 99, 99, 99, 99, 99, 99, 99,
    99, 99, 99, 99, 99, 99, 99, 99,
    99, 99, 99, 99, 99, 99, 99, 99,
]);

// Zigzag scan order mapping zigzag index -> natural 8x8 index.
const ZIGZAG_TO_NATURAL = new Uint8Array([
    0, 1, 8, 16, 9, 2, 3, 10,
    17, 24, 32, 25, 18, 11, 4, 5,
    12, 19, 26, 33, 40, 48, 41, 34,
    27, 20, 13, 6, 7, 14, 21, 28,
    35, 42, 49, 56, 57, 50, 43, 36,
    29, 22, 15, 23, 30, 37, 44, 51,
    58, 59, 52, 45, 38, 31, 39, 46,
    53, 60, 61, 54, 47, 55, 62, 63,
]);

// Standard ITU-T.81 Annex K.3 Huffman specifications.
const STD_DC_LUM_NRCODES = [0, 0, 1, 5, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0];
const STD_DC_LUM_VALUES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];

const STD_DC_CHR_NRCODES = [0, 0, 3, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0];
const STD_DC_CHR_VALUES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];

const STD_AC_LUM_NRCODES = [0, 0, 2, 1, 3, 3, 2, 4, 3, 5, 5, 4, 4, 0, 0, 1, 0x7d];
const STD_AC_LUM_VALUES = [
    0x01, 0x02, 0x03, 0x00, 0x04, 0x11, 0x05, 0x12,
    0x21, 0x31, 0x41, 0x06, 0x13, 0x51, 0x61, 0x07,
    0x22, 0x71, 0x14, 0x32, 0x81, 0x91, 0xa1, 0x08,
    0x23, 0x42, 0xb1, 0xc1, 0x15, 0x52, 0xd1, 0xf0,
    0x24, 0x33, 0x62, 0x72, 0x82, 0x09, 0x0a, 0x16,
    0x17, 0x18, 0x19, 0x1a, 0x25, 0x26, 0x27, 0x28,
    0x29, 0x2a, 0x34, 0x35, 0x36, 0x37, 0x38, 0x39,
    0x3a, 0x43, 0x44, 0x45, 0x46, 0x47, 0x48, 0x49,
    0x4a, 0x53, 0x54, 0x55, 0x56, 0x57, 0x58, 0x59,
    0x5a, 0x63, 0x64, 0x65, 0x66, 0x67, 0x68, 0x69,
    0x6a, 0x73, 0x74, 0x75, 0x76, 0x77, 0x78, 0x79,
    0x7a, 0x83, 0x84, 0x85, 0x86, 0x87, 0x88, 0x89,
    0x8a, 0x92, 0x93, 0x94, 0x95, 0x96, 0x97, 0x98,
    0x99, 0x9a, 0xa2, 0xa3, 0xa4, 0xa5, 0xa6, 0xa7,
    0xa8, 0xa9, 0xaa, 0xb2, 0xb3, 0xb4, 0xb5, 0xb6,
    0xb7, 0xb8, 0xb9, 0xba, 0xc2, 0xc3, 0xc4, 0xc5,
    0xc6, 0xc7, 0xc8, 0xc9, 0xca, 0xd2, 0xd3, 0xd4,
    0xd5, 0xd6, 0xd7, 0xd8, 0xd9, 0xda, 0xe1, 0xe2,
    0xe3, 0xe4, 0xe5, 0xe6, 0xe7, 0xe8, 0xe9, 0xea,
    0xf1, 0xf2, 0xf3, 0xf4, 0xf5, 0xf6, 0xf7, 0xf8,
    0xf9, 0xfa,
];

const STD_AC_CHR_NRCODES = [0, 0, 2, 1, 2, 4, 4, 3, 4, 7, 5, 4, 4, 0, 1, 2, 0x77];
const STD_AC_CHR_VALUES = [
    0x00, 0x01, 0x02, 0x03, 0x11, 0x04, 0x05, 0x21,
    0x31, 0x06, 0x12, 0x41, 0x51, 0x07, 0x61, 0x71,
    0x13, 0x22, 0x32, 0x81, 0x08, 0x14, 0x42, 0x91,
    0xa1, 0xb1, 0xc1, 0x09, 0x23, 0x33, 0x52, 0xf0,
    0x15, 0x62, 0x72, 0xd1, 0x0a, 0x16, 0x24, 0x34,
    0xe1, 0x25, 0xf1, 0x17, 0x18, 0x19, 0x1a, 0x26,
    0x27, 0x28, 0x29, 0x2a, 0x35, 0x36, 0x37, 0x38,
    0x39, 0x3a, 0x43, 0x44, 0x45, 0x46, 0x47, 0x48,
    0x49, 0x4a, 0x53, 0x54, 0x55, 0x56, 0x57, 0x58,
    0x59, 0x5a, 0x63, 0x64, 0x65, 0x66, 0x67, 0x68,
    0x69, 0x6a, 0x73, 0x74, 0x75, 0x76, 0x77, 0x78,
    0x79, 0x7a, 0x82, 0x83, 0x84, 0x85, 0x86, 0x87,
    0x88, 0x89, 0x8a, 0x92, 0x93, 0x94, 0x95, 0x96,
    0x97, 0x98, 0x99, 0x9a, 0xa2, 0xa3, 0xa4, 0xa5,
    0xa6, 0xa7, 0xa8, 0xa9, 0xaa, 0xb2, 0xb3, 0xb4,
    0xb5, 0xb6, 0xb7, 0xb8, 0xb9, 0xba, 0xc2, 0xc3,
    0xc4, 0xc5, 0xc6, 0xc7, 0xc8, 0xc9, 0xca, 0xd2,
    0xd3, 0xd4, 0xd5, 0xd6, 0xd7, 0xd8, 0xd9, 0xda,
    0xe2, 0xe3, 0xe4, 0xe5, 0xe6, 0xe7, 0xe8, 0xe9,
    0xea, 0xf2, 0xf3, 0xf4, 0xf5, 0xf6, 0xf7, 0xf8,
    0xf9, 0xfa,
];

interface HuffmanTable {
    codes: Uint16Array;
    lengths: Uint8Array;
}

function buildHuffmanTable(nrcodes: readonly number[], values: readonly number[]): HuffmanTable {
    const codes = new Uint16Array(256);
    const lengths = new Uint8Array(256);
    let code = 0;
    let valueIndex = 0;
    for (let bits = 1; bits <= 16; bits++) {
        const count = nrcodes[bits] || 0;
        for (let i = 0; i < count; i++) {
            const sym = values[valueIndex++];
            codes[sym] = code;
            lengths[sym] = bits;
            code++;
        }
        code <<= 1;
    }
    return { codes, lengths };
}

const HUFF_DC_LUM = buildHuffmanTable(STD_DC_LUM_NRCODES, STD_DC_LUM_VALUES);
const HUFF_DC_CHR = buildHuffmanTable(STD_DC_CHR_NRCODES, STD_DC_CHR_VALUES);
const HUFF_AC_LUM = buildHuffmanTable(STD_AC_LUM_NRCODES, STD_AC_LUM_VALUES);
const HUFF_AC_CHR = buildHuffmanTable(STD_AC_CHR_NRCODES, STD_AC_CHR_VALUES);

// Orthonormal 1D DCT basis matrix C[u * 8 + x] = alpha(u) * cos((2x + 1) * u * pi / 16) * 0.5
const DCT_BASIS = (() => {
    const m = new Float64Array(64);
    for (let u = 0; u < 8; u++) {
        const alpha = u === 0 ? 1 / Math.SQRT2 : 1;
        for (let x = 0; x < 8; x++) {
            m[u * 8 + x] = alpha * 0.5 * Math.cos(((2 * x + 1) * u * Math.PI) / 16);
        }
    }
    return m;
})();

function scaleQuantTable(base: Uint8Array, quality: number): { natural: Uint8Array; inv: Float64Array } {
    const q = Math.max(1, Math.min(100, Math.round(quality)));
    const scale = q < 50 ? Math.floor(5000 / q) : 200 - q * 2;
    const natural = new Uint8Array(64);
    const inv = new Float64Array(64);
    for (let i = 0; i < 64; i++) {
        let val = Math.floor((base[i] * scale + 50) / 100);
        if (val < 1) val = 1;
        if (val > 255) val = 255;
        natural[i] = val;
        inv[i] = 1 / val;
    }
    return { natural, inv };
}

function bitLength(absVal: number): number {
    let n = 0;
    let v = absVal;
    while (v > 0) {
        n++;
        v >>= 1;
    }
    return n;
}

export interface StreamingJpegEncoderOptions {
    readonly width: number;
    readonly height: number;
    readonly quality?: number;
    readonly pxPerMm?: number;
    readonly onChunk: (chunk: Uint8Array) => void;
}

/**
 * Baseline DCT JPEG encoder that consumes horizontal RGBA strips and streams compressed JFIF chunks.
 * Uses 4:4:4 sampling for quality >= 90 to keep thin annotations sharp, and 4:2:0 below 90.
 */
export class StreamingJpegEncoder {
    private readonly width: number;
    private readonly height: number;
    private readonly subsample420: boolean;
    private readonly mcuH: number;
    private readonly mcuW: number;
    private readonly qLum: { natural: Uint8Array; inv: Float64Array };
    private readonly qChr: { natural: Uint8Array; inv: Float64Array };
    private readonly onChunk: (chunk: Uint8Array) => void;

    private readonly outBuffer: Uint8Array = new Uint8Array(65536);
    private outPos: number = 0;
    private bitBuf: number = 0;
    private bitCnt: number = 0;

    private prevDcY: number = 0;
    private prevDcCb: number = 0;
    private prevDcCr: number = 0;

    private readonly bandRgba: Uint8Array;
    private bandRows: number = 0;
    private rowsWritten: number = 0;
    private finished: boolean = false;

    // Preallocated scratch buffers to avoid allocations per MCU.
    private readonly yBlocks: Float64Array[] = [
        new Float64Array(64),
        new Float64Array(64),
        new Float64Array(64),
        new Float64Array(64),
    ];
    private readonly cbBlock: Float64Array = new Float64Array(64);
    private readonly crBlock: Float64Array = new Float64Array(64);
    private readonly dctTmp: Float64Array = new Float64Array(64);
    private readonly dctQuant: Int32Array = new Int32Array(64);

    public constructor(options: StreamingJpegEncoderOptions) {
        this.width = Math.max(1, Math.min(65535, Math.floor(options.width)));
        this.height = Math.max(1, Math.min(65535, Math.floor(options.height)));
        const quality = Math.max(1, Math.min(100, Math.round(options.quality ?? 92)));
        this.subsample420 = quality < 90;
        this.mcuW = this.subsample420 ? 16 : 8;
        this.mcuH = this.subsample420 ? 16 : 8;
        this.qLum = scaleQuantTable(STD_LUMINANCE_Q, quality);
        this.qChr = scaleQuantTable(STD_CHROMINANCE_Q, quality);
        this.onChunk = options.onChunk;
        this.bandRgba = new Uint8Array(this.width * 4 * this.mcuH);

        this.writeHeaders(options.pxPerMm);
    }

    private writeByte(byte: number): void {
        this.outBuffer[this.outPos++] = byte & 0xff;
        if (this.outPos >= this.outBuffer.length) {
            this.flushBuffer();
        }
    }

    private writeWord(word: number): void {
        this.writeByte((word >>> 8) & 0xff);
        this.writeByte(word & 0xff);
    }

    private writeBytes(bytes: readonly number[] | Uint8Array): void {
        for (let i = 0; i < bytes.length; i++) {
            this.writeByte(bytes[i]);
        }
    }

    private flushBuffer(): void {
        if (this.outPos <= 0) return;
        this.onChunk(this.outBuffer.slice(0, this.outPos));
        this.outPos = 0;
    }

    private writeBits(code: number, length: number): void {
        let bits = this.bitCnt + length;
        let buf = (this.bitBuf << length) | (code & ((1 << length) - 1));
        while (bits >= 8) {
            bits -= 8;
            const b = (buf >>> bits) & 0xff;
            this.writeByte(b);
            if (b === 0xff) {
                this.writeByte(0x00);
            }
        }
        this.bitBuf = buf & ((1 << bits) - 1);
        this.bitCnt = bits;
    }

    private flushBits(): void {
        if (this.bitCnt > 0) {
            const pad = 8 - this.bitCnt;
            const b = ((this.bitBuf << pad) | ((1 << pad) - 1)) & 0xff;
            this.writeByte(b);
            if (b === 0xff) {
                this.writeByte(0x00);
            }
            this.bitBuf = 0;
            this.bitCnt = 0;
        }
    }

    private writeHeaders(pxPerMm?: number): void {
        // SOI
        this.writeWord(0xffd8);

        // APP0 JFIF 1.01
        const dpi = pxPerMm && Number.isFinite(pxPerMm) && pxPerMm > 0
            ? Math.max(1, Math.min(65535, Math.round(pxPerMm * 25.4)))
            : 96;
        this.writeWord(0xffe0);
        this.writeWord(16);
        this.writeBytes([0x4a, 0x46, 0x49, 0x46, 0x00]); // "JFIF\0"
        this.writeByte(1);
        this.writeByte(1);
        this.writeByte(1); // units: dots per inch
        this.writeWord(dpi);
        this.writeWord(dpi);
        this.writeByte(0);
        this.writeByte(0);

        // DQT (Luminance id=0, Chrominance id=1)
        this.writeWord(0xffdb);
        this.writeWord(2 + 2 * 65);
        this.writeByte(0);
        for (let z = 0; z < 64; z++) {
            this.writeByte(this.qLum.natural[ZIGZAG_TO_NATURAL[z]]);
        }
        this.writeByte(1);
        for (let z = 0; z < 64; z++) {
            this.writeByte(this.qChr.natural[ZIGZAG_TO_NATURAL[z]]);
        }

        // SOF0 Baseline DCT
        this.writeWord(0xffc0);
        this.writeWord(17);
        this.writeByte(8);
        this.writeWord(this.height);
        this.writeWord(this.width);
        this.writeByte(3);
        const hvLum = this.subsample420 ? 0x22 : 0x11;
        this.writeBytes([1, hvLum, 0]);
        this.writeBytes([2, 0x11, 1]);
        this.writeBytes([3, 0x11, 1]);

        // DHT
        this.writeDht(0x00, STD_DC_LUM_NRCODES, STD_DC_LUM_VALUES);
        this.writeDht(0x10, STD_AC_LUM_NRCODES, STD_AC_LUM_VALUES);
        this.writeDht(0x01, STD_DC_CHR_NRCODES, STD_DC_CHR_VALUES);
        this.writeDht(0x11, STD_AC_CHR_NRCODES, STD_AC_CHR_VALUES);

        // SOS
        this.writeWord(0xffda);
        this.writeWord(12);
        this.writeByte(3);
        this.writeBytes([1, 0x00]);
        this.writeBytes([2, 0x11]);
        this.writeBytes([3, 0x11]);
        this.writeBytes([0, 63, 0]);
    }

    private writeDht(htInfo: number, nrcodes: readonly number[], values: readonly number[]): void {
        this.writeWord(0xffc4);
        this.writeWord(2 + 1 + 16 + values.length);
        this.writeByte(htInfo);
        for (let i = 1; i <= 16; i++) {
            this.writeByte(nrcodes[i] || 0);
        }
        this.writeBytes(values);
    }

    private encodeBlock(
        block: Float64Array,
        qInv: Float64Array,
        prevDc: number,
        huffDc: HuffmanTable,
        huffAc: HuffmanTable,
    ): number {
        const tmp = this.dctTmp;
        const basis = DCT_BASIS;
        for (let y = 0; y < 8; y++) {
            const rowOff = y * 8;
            const b0 = block[rowOff];
            const b1 = block[rowOff + 1];
            const b2 = block[rowOff + 2];
            const b3 = block[rowOff + 3];
            const b4 = block[rowOff + 4];
            const b5 = block[rowOff + 5];
            const b6 = block[rowOff + 6];
            const b7 = block[rowOff + 7];
            for (let u = 0; u < 8; u++) {
                const cOff = u * 8;
                tmp[rowOff + u] =
                    b0 * basis[cOff] +
                    b1 * basis[cOff + 1] +
                    b2 * basis[cOff + 2] +
                    b3 * basis[cOff + 3] +
                    b4 * basis[cOff + 4] +
                    b5 * basis[cOff + 5] +
                    b6 * basis[cOff + 6] +
                    b7 * basis[cOff + 7];
            }
        }

        const qOut = this.dctQuant;
        for (let u = 0; u < 8; u++) {
            const t0 = tmp[u];
            const t1 = tmp[8 + u];
            const t2 = tmp[16 + u];
            const t3 = tmp[24 + u];
            const t4 = tmp[32 + u];
            const t5 = tmp[40 + u];
            const t6 = tmp[48 + u];
            const t7 = tmp[56 + u];
            for (let v = 0; v < 8; v++) {
                const cOff = v * 8;
                const coeff =
                    t0 * basis[cOff] +
                    t1 * basis[cOff + 1] +
                    t2 * basis[cOff + 2] +
                    t3 * basis[cOff + 3] +
                    t4 * basis[cOff + 4] +
                    t5 * basis[cOff + 5] +
                    t6 * basis[cOff + 6] +
                    t7 * basis[cOff + 7];
                const idx = v * 8 + u;
                qOut[idx] = Math.round(coeff * qInv[idx]);
            }
        }

        const dc = qOut[0];
        const diff = dc - prevDc;
        if (diff === 0) {
            this.writeBits(huffDc.codes[0], huffDc.lengths[0]);
        } else {
            const absDiff = diff < 0 ? -diff : diff;
            const nbits = bitLength(absDiff);
            this.writeBits(huffDc.codes[nbits], huffDc.lengths[nbits]);
            const mantissa = diff < 0 ? diff - 1 : diff;
            this.writeBits(mantissa, nbits);
        }

        let zeroRun = 0;
        for (let z = 1; z < 64; z++) {
            const val = qOut[ZIGZAG_TO_NATURAL[z]];
            if (val === 0) {
                zeroRun++;
                continue;
            }
            while (zeroRun >= 16) {
                this.writeBits(huffAc.codes[0xf0], huffAc.lengths[0xf0]);
                zeroRun -= 16;
            }
            const absVal = val < 0 ? -val : val;
            const nbits = bitLength(absVal);
            const sym = (zeroRun << 4) | nbits;
            this.writeBits(huffAc.codes[sym], huffAc.lengths[sym]);
            const mantissa = val < 0 ? val - 1 : val;
            this.writeBits(mantissa, nbits);
            zeroRun = 0;
        }
        if (zeroRun > 0) {
            this.writeBits(huffAc.codes[0x00], huffAc.lengths[0x00]);
        }

        return dc;
    }

    private encodeBand(): void {
        const width = this.width;
        const rowStride = width * 4;
        const band = this.bandRgba;

        if (!this.subsample420) {
            const yBlock = this.yBlocks[0];
            const cb = this.cbBlock;
            const cr = this.crBlock;
            for (let mx = 0; mx < width; mx += 8) {
                for (let by = 0; by < 8; by++) {
                    const rowOff = by * rowStride;
                    const dstOff = by * 8;
                    for (let bx = 0; bx < 8; bx++) {
                        const px = Math.min(width - 1, mx + bx);
                        const si = rowOff + px * 4;
                        const r = band[si];
                        const g = band[si + 1];
                        const b = band[si + 2];
                        const idx = dstOff + bx;
                        yBlock[idx] = 0.299 * r + 0.587 * g + 0.114 * b - 128;
                        cb[idx] = -0.168736 * r - 0.331264 * g + 0.5 * b;
                        cr[idx] = 0.5 * r - 0.418688 * g - 0.081312 * b;
                    }
                }
                this.prevDcY = this.encodeBlock(yBlock, this.qLum.inv, this.prevDcY, HUFF_DC_LUM, HUFF_AC_LUM);
                this.prevDcCb = this.encodeBlock(cb, this.qChr.inv, this.prevDcCb, HUFF_DC_CHR, HUFF_AC_CHR);
                this.prevDcCr = this.encodeBlock(cr, this.qChr.inv, this.prevDcCr, HUFF_DC_CHR, HUFF_AC_CHR);
            }
            return;
        }

        const cb = this.cbBlock;
        const cr = this.crBlock;
        for (let mx = 0; mx < width; mx += 16) {
            for (let qy = 0; qy < 2; qy++) {
                for (let qx = 0; qx < 2; qx++) {
                    const block = this.yBlocks[qy * 2 + qx];
                    const baseX = mx + qx * 8;
                    const baseY = qy * 8;
                    for (let by = 0; by < 8; by++) {
                        const rowOff = (baseY + by) * rowStride;
                        const dstOff = by * 8;
                        for (let bx = 0; bx < 8; bx++) {
                            const px = Math.min(width - 1, baseX + bx);
                            const si = rowOff + px * 4;
                            const r = band[si];
                            const g = band[si + 1];
                            const b = band[si + 2];
                            block[dstOff + bx] = 0.299 * r + 0.587 * g + 0.114 * b - 128;
                        }
                    }
                }
            }
            for (let by = 0; by < 8; by++) {
                const y0 = by * 2;
                const y1 = y0 + 1;
                const r0Off = y0 * rowStride;
                const r1Off = y1 * rowStride;
                const dstOff = by * 8;
                for (let bx = 0; bx < 8; bx++) {
                    const x0 = Math.min(width - 1, mx + bx * 2);
                    const x1 = Math.min(width - 1, mx + bx * 2 + 1);
                    const i00 = r0Off + x0 * 4;
                    const i01 = r0Off + x1 * 4;
                    const i10 = r1Off + x0 * 4;
                    const i11 = r1Off + x1 * 4;
                    const r = (band[i00] + band[i01] + band[i10] + band[i11]) * 0.25;
                    const g = (band[i00 + 1] + band[i01 + 1] + band[i10 + 1] + band[i11 + 1]) * 0.25;
                    const b = (band[i00 + 2] + band[i01 + 2] + band[i10 + 2] + band[i11 + 2]) * 0.25;
                    const idx = dstOff + bx;
                    cb[idx] = -0.168736 * r - 0.331264 * g + 0.5 * b;
                    cr[idx] = 0.5 * r - 0.418688 * g - 0.081312 * b;
                }
            }
            for (let i = 0; i < 4; i++) {
                this.prevDcY = this.encodeBlock(this.yBlocks[i], this.qLum.inv, this.prevDcY, HUFF_DC_LUM, HUFF_AC_LUM);
            }
            this.prevDcCb = this.encodeBlock(cb, this.qChr.inv, this.prevDcCb, HUFF_DC_CHR, HUFF_AC_CHR);
            this.prevDcCr = this.encodeBlock(cr, this.qChr.inv, this.prevDcCr, HUFF_DC_CHR, HUFF_AC_CHR);
        }
    }

    public pushStrip(rgba: Uint8Array, rows: number): void {
        if (this.finished) throw new Error('StreamingJpegEncoder already finished');
        const rowStride = this.width * 4;
        const safeRows = Math.min(Math.max(0, Math.floor(rows)), this.height - this.rowsWritten);
        if (rgba.length < safeRows * rowStride) {
            throw new Error(`Expected at least ${safeRows * rowStride} RGBA bytes, got ${rgba.length}`);
        }

        let offsetRows = 0;
        while (offsetRows < safeRows) {
            const needed = this.mcuH - this.bandRows;
            const take = Math.min(needed, safeRows - offsetRows);
            this.bandRgba.set(
                rgba.subarray(offsetRows * rowStride, (offsetRows + take) * rowStride),
                this.bandRows * rowStride,
            );
            this.bandRows += take;
            this.rowsWritten += take;
            offsetRows += take;

            if (this.bandRows === this.mcuH) {
                this.encodeBand();
                this.bandRows = 0;
            }
        }
    }

    public finish(): void {
        if (this.finished) return;
        this.finished = true;
        if (this.rowsWritten !== this.height) {
            throw new Error(`JPEG height mismatch: wrote ${this.rowsWritten} of ${this.height} rows`);
        }
        if (this.bandRows > 0) {
            const rowStride = this.width * 4;
            const lastRowStart = (this.bandRows - 1) * rowStride;
            const lastRow = this.bandRgba.subarray(lastRowStart, lastRowStart + rowStride);
            for (let r = this.bandRows; r < this.mcuH; r++) {
                this.bandRgba.set(lastRow, r * rowStride);
            }
            this.encodeBand();
            this.bandRows = 0;
        }
        this.flushBits();
        this.writeWord(0xffd9); // EOI
        this.flushBuffer();
    }
}
