/** Serializes encoder requests and does not acknowledge a strip until its writes finish. */
export class ExportEncoderSession {
    private pending: { reply: string; resolve: () => void; reject: (err: Error) => void } | null = null;
    private error: Error | null = null;
    private writes = Promise.resolve();
    private readonly chunks: ArrayBuffer[] = [];
    public bytesWritten = 0;

    public constructor(
        private readonly worker: Worker,
        private readonly signal?: AbortSignal,
        private readonly write?: (chunk: Uint8Array) => Promise<void>,
    ) {
        worker.onmessage = event => this.receive(event.data);
        worker.onerror = event => this.fail(new Error(event.message || 'Encoder failed'));
        worker.onmessageerror = () => this.fail(new Error('Invalid encoder message'));
        signal?.addEventListener('abort', this.cancel);
        if (signal?.aborted) this.cancel();
    }

    private readonly cancel = () => this.fail(new DOMException('Export aborted', 'AbortError'));

    private fail(error: Error): void {
        if (this.error) return;
        this.error = error;
        this.pending?.reject(error);
        this.pending = null;
    }

    private receive(msg: { type: string; buffer?: ArrayBuffer; message?: string }): void {
        if (this.error) return;
        if (msg.type === 'error') return this.fail(new Error(msg.message || 'Encoder failed'));
        if (msg.type === 'chunk' && msg.buffer) {
            const buffer = msg.buffer;
            this.bytesWritten += buffer.byteLength;
            if (!this.write) this.chunks.push(buffer);
            else this.writes = this.writes.then(async () => {
                if (!this.error) await this.write(new Uint8Array(buffer));
            }).catch(error => this.fail(error));
            return;
        }
        const pending = this.pending;
        if (pending && pending.reply === msg.type) {
            this.writes.then(() => {
                if (this.pending !== pending) return;
                this.pending = null;
                pending.resolve();
            });
        }
    }

    public send(message: object, reply: 'ready' | 'ack' | 'done', transfer: Transferable[] = []): Promise<void> {
        if (this.error) return Promise.reject(this.error);
        if (this.pending) return Promise.reject(new Error('Encoder busy'));
        return new Promise((resolve, reject) => {
            this.pending = { reply, resolve, reject };
            this.worker.postMessage(message, transfer);
        });
    }

    public blob(type: string): Blob {
        return new Blob(this.chunks, { type });
    }

    public dispose(): void {
        this.signal?.removeEventListener('abort', this.cancel);
        this.cancel();
        this.worker.terminate();
    }
}
