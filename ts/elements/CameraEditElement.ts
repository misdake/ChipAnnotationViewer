import { customElement, html } from "lit-element";
import { ViewFramePanel } from "./ViewFramePanel";
import { annotationHistory } from "../history/AnnotationHistory";
import { deleteIcon } from "../util/Icons";

@customElement("cameraedit-element")
export class CameraEditElement extends ViewFramePanel {
    protected readonly isExport = false;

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
        const cam = this.frame;
        const hasCam = !!cam;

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
            ${hasCam ? this.renderFrameInfo(cam) : html`
                <div class="cameraEmptyHint">Drag on the canvas to draw an initial view frame, or click Current View.</div>
            `}
        `;
    }
}
