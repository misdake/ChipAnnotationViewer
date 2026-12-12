import {html, LitElement, property} from "lit-element";
import type {Canvas} from "../Canvas";
import type {AnnotationCameraRect} from "../data/Annotation";
import {aabbToWorldRect} from "../editors/RectGeometry";
import {annotationHistory} from "../history/AnnotationHistory";

function formatMm(value: number): string {
    return String(Math.round(value * 100) / 100);
}

export abstract class ViewFramePanel extends LitElement {
    @property() canvas: Canvas;
    protected abstract readonly isExport: boolean;
    private unsubscribeHistory?: () => void;
    private unsubscribeRender?: () => void;
    private lastRectKey = "";

    protected get frame(): AnnotationCameraRect {
        return this.isExport ? this.canvas?.getExportRect() : this.canvas?.getCameraRect();
    }

    connectedCallback(): void {
        super.connectedCallback();
        this.unsubscribeHistory = annotationHistory.subscribe(this.syncFromCanvas);
        this.observeCanvas();
    }

    protected updated(changed: Map<PropertyKey, unknown>): void {
        if (changed.has("canvas")) this.observeCanvas();
    }

    disconnectedCallback(): void {
        this.unsubscribeHistory?.();
        this.unsubscribeRender?.();
        super.disconnectedCallback();
    }

    private observeCanvas(): void {
        this.unsubscribeRender?.();
        if (this.isConnected) this.unsubscribeRender = this.canvas?.registerAfterRender(this.syncFromCanvas);
    }

    private readonly syncFromCanvas = () => {
        const r = this.frame;
        const key = r ? [r.x1, r.y1, r.x2, r.y2].map(n => n.toFixed(4)).join(",") : "";
        if (key !== this.lastRectKey) {
            this.lastRectKey = key;
            this.requestUpdate();
        }
    };

    protected setFromCurrentView(): void {
        const visible = this.canvas?.getVisibleWorldAABB();
        if (!visible) return;
        const rect = aabbToWorldRect(visible);
        if (this.isExport) annotationHistory.setExportView(this.canvas, rect, "exportView.setFromView");
        else annotationHistory.setCamera(this.canvas, rect, "camera.setFromView");
        this.canvas.getElement().focus({preventScroll: true});
    }

    protected renderFrameInfo(rect: AnnotationCameraRect) {
        const w = rect.x2 - rect.x1, h = rect.y2 - rect.y1;
        const aspect = h > 0 ? Math.round(w / h * 100) / 100 : 0;
        return html`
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
                    <strong class="chipEditValue">${formatMm(rect.x1)}, ${formatMm(rect.y1)} mm</strong>
                </div>
            </div>
        `;
    }

    createRenderRoot() {
        return this;
    }
}
