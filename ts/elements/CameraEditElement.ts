import { customElement, html, LitElement, property } from "lit-element";
import { Canvas } from "../Canvas";
import { aabbToWorldRect } from "../editors/RectGeometry";
import { annotationHistory } from "../history/AnnotationHistory";
import { deleteIcon } from "../util/Icons";

function formatMm(value: number): string {
    return `${Math.round(value * 100) / 100}`;
}

@customElement("cameraedit-element")
export class CameraEditElement extends LitElement {
    @property()
    canvas: Canvas;

    private lastCameraKey: string = "";
    private unsubscribeHistory: () => void = null;
    private afterRenderRegistered: boolean = false;

    connectedCallback(): void {
        super.connectedCallback();
        this.unsubscribeHistory = annotationHistory.subscribe(() => {
            this.syncFromCanvas();
        });
        if (this.canvas && !this.afterRenderRegistered) {
            this.registerCanvasSync();
        }
    }

    protected firstUpdated(_changedProperties: Map<PropertyKey, unknown>): void {
        super.firstUpdated(_changedProperties);
        if (this.canvas && !this.afterRenderRegistered) {
            this.registerCanvasSync();
        }
    }

    disconnectedCallback(): void {
        if (this.unsubscribeHistory) {
            this.unsubscribeHistory();
            this.unsubscribeHistory = null;
        }
        super.disconnectedCallback();
    }

    private registerCanvasSync(): void {
        if (!this.canvas || this.afterRenderRegistered) return;
        this.afterRenderRegistered = true;
        this.canvas.registerAfterRender(() => {
            if (!this.isConnected) return;
            this.syncFromCanvas();
        });
    }

    private syncFromCanvas(): void {
        const cam = this.canvas ? this.canvas.getCameraRect() : null;
        const nextKey = cam ? `${cam.x1.toFixed(4)},${cam.y1.toFixed(4)},${cam.x2.toFixed(4)},${cam.y2.toFixed(4)}` : "";
        if (nextKey !== this.lastCameraKey) {
            this.lastCameraKey = nextKey;
            this.requestUpdate();
        }
    }

    private setFromCurrentView(): void {
        if (!this.canvas) return;
        const visible = this.canvas.getVisibleWorldAABB();
        if (!visible) return;
        annotationHistory.setCamera(this.canvas, aabbToWorldRect(visible), "camera.setFromView");
        this.canvas.getElement().focus({ preventScroll: true });
        this.requestUpdate();
    }

    private previewCamera(): void {
        if (!this.canvas) return;
        this.canvas.focusCamera();
        this.canvas.getElement().focus({ preventScroll: true });
    }

    private clearCamera(): void {
        if (!this.canvas) return;
        annotationHistory.setCamera(this.canvas, null, "camera.clear");
        this.canvas.getElement().focus({ preventScroll: true });
        this.requestUpdate();
    }

    render() {
        const cam = this.canvas ? this.canvas.getCameraRect() : null;
        const hasCam = !!cam;
        const w = cam ? cam.x2 - cam.x1 : 0;
        const h = cam ? cam.y2 - cam.y1 : 0;
        const aspect = cam && h > 0 ? Math.round((w / h) * 100) / 100 : 0;

        return html`
            <div class="toolButtonRow cameraActionRow">
                <button
                    class="configButton cameraActionButton"
                    type="button"
                    title="Set initial view to current viewport"
                    @click=${() => this.setFromCurrentView()}
                >Current View</button>
                <button
                    class="configButton cameraActionButton"
                    type="button"
                    ?disabled=${!hasCam}
                    title="Preview initial view"
                    @click=${() => this.previewCamera()}
                >Preview</button>
                <button
                    class="iconButton deleteIconButton"
                    type="button"
                    ?disabled=${!hasCam}
                    title="Clear initial view"
                    aria-label="Clear initial view"
                    @click=${() => this.clearCamera()}
                >${deleteIcon}</button>
            </div>
            ${hasCam ? html`
                <div class="chipEditInfo">
                    <div class="chipEditRow">
                        <span class="chipEditLabel">Frame</span>
                        <strong class="chipEditValue">${formatMm(w)} × ${formatMm(h)} mm</strong>
                    </div>
                    <div class="chipEditRow">
                        <span class="chipEditLabel">Aspect</span>
                        <strong class="chipEditValue">${aspect} : 1</strong>
                    </div>
                    <div class="chipEditRow">
                        <span class="chipEditLabel">Origin</span>
                        <strong class="chipEditValue">${formatMm(cam.x1)}, ${formatMm(cam.y1)} mm</strong>
                    </div>
                </div>
            ` : html`
                <div class="cameraEmptyHint">Drag on the canvas to draw an initial view frame, or click Current View.</div>
            `}
        `;
    }

    createRenderRoot() {
        return this;
    }
}
