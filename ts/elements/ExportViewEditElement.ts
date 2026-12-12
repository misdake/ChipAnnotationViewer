import { customElement, html, property } from "lit-element";
import { ViewFramePanel } from "./ViewFramePanel";
import { aabbToWorldRect } from "../editors/RectGeometry";
import { EXPORT_VIEW_FIT_PADDING_MM, padWorldRect } from "../export/ExportMath";
import { annotationHistory } from "../history/AnnotationHistory";
import { Selection, SelectType } from "../scene/Selection";
import { deleteIcon } from "../util/Icons";

@customElement("exportviewedit-element")
export class ExportViewEditElement extends ViewFramePanel {
    protected readonly isExport = true;
    @property() onOpenExportDialog?: () => void;

    private setFromInitialView(): void {
        if (!this.canvas) return;
        const cam = this.canvas.getCameraRect();
        if (!cam) return;
        annotationHistory.setExportView(this.canvas, cam, "exportView.setFromInitialView");
        this.canvas.getElement().focus({ preventScroll: true });
        this.requestUpdate();
    }

    private fitContentBounds(): void {
        if (!this.canvas) return;
        const combined = this.canvas.getExportContentWorldAABB();
        if (!combined) return;
        const padded = padWorldRect(aabbToWorldRect(combined), EXPORT_VIEW_FIT_PADDING_MM);
        annotationHistory.setExportView(this.canvas, padded, "exportView.fitContent");
        this.canvas.getElement().focus({ preventScroll: true });
        this.requestUpdate();
    }

    private previewExportRect(): void {
        if (!this.canvas) return;
        this.canvas.focusExportRect();
        this.canvas.getElement().focus({ preventScroll: true });
    }

    private clearExportRect(): void {
        if (!this.canvas) return;
        annotationHistory.setExportView(this.canvas, null, "exportView.clear");
        Selection.deselect(SelectType.EXPORT_VIEW);
        this.canvas.getElement().focus({ preventScroll: true });
        this.requestUpdate();
    }

    render() {
        const rect = this.frame;
        const hasRect = !!rect;
        const hasCam = !!(this.canvas && this.canvas.getCameraRect());
        const hasChips = !!(this.canvas && this.canvas.getNodes().length > 0);
        const hasContent = hasChips || !!(this.canvas && (this.canvas.env.polylines.length + this.canvas.env.texts.length) > 0);

        return html`
            <button
                class="exportViewPrimaryBtn"
                type="button"
                ?disabled=${!hasRect}
                title=${hasRect ? "Configure resolution, layers, and export image" : "Define an Export View frame first"}
                @click=${() => this.onOpenExportDialog?.()}
            >
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M7 10l5 5 5-5"/><path d="M12 15V3"/></svg>
                <span>Export Image...</span>
            </button>
            <div class="toolButtonRow cameraActionRow exportViewActionRow">
                <button
                    class="configButton cameraActionButton"
                    type="button"
                    title="Set export view to current viewport"
                    @click=${() => this.setFromCurrentView()}
                >Current View</button>
                <button
                    class="configButton cameraActionButton"
                    type="button"
                    ?disabled=${!hasCam}
                    title=${hasCam ? "Copy frame from Initial View" : "No Initial View defined"}
                    @click=${() => this.setFromInitialView()}
                >Initial</button>
                <button
                    class="configButton cameraActionButton"
                    type="button"
                    ?disabled=${!hasContent}
                    title="Fit Export View to chips and annotations (+0.5 mm)"
                    @click=${() => this.fitContentBounds()}
                >Fit</button>
                <button
                    class="configButton cameraActionButton"
                    type="button"
                    ?disabled=${!hasRect}
                    title="Zoom viewport to Export View"
                    @click=${() => this.previewExportRect()}
                >Preview</button>
                <button
                    class="iconButton deleteIconButton"
                    type="button"
                    ?disabled=${!hasRect}
                    title="Clear Export View"
                    aria-label="Clear Export View"
                    @click=${() => this.clearExportRect()}
                >${deleteIcon}</button>
            </div>
            ${hasRect ? this.renderFrameInfo(rect) : html`
                <div class="cameraEmptyHint">Drag on the canvas to draw an export frame, or click Fit / Current View.</div>
            `}
        `;
    }
}
