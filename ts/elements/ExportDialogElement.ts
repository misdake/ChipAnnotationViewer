import { customElement, html, LitElement, property } from "lit-element";
import { Canvas } from "../Canvas";
import { AnnotationCameraRect } from "../data/Annotation";
import {
    computeDefaultExportPxPerMm,
    computeDensityPresets,
    computeExportDimensions,
    computeMaxNativePxPerMm,
    computeSingleChipEffectiveRatio,
    computeSingleChipRatioPxPerMm,
    dpiToPxPerMm,
    EXPORT_HIGH_MP_WARNING,
    ExportDensityUnit,
    ExportImageFormat,
    formatDensityInputValue,
    formatExportRatioLabel,
    MAX_EXPORT_DIMENSION,
    pxPerMmToDpi,
    SINGLE_CHIP_RATIO_PRESETS,
} from "../export/ExportMath";
import { runTiledExport, TiledExportProgress } from "../export/TiledExportRenderer";
import { CHIP_SCALE_EPSILON } from "../scene/ChipTransform";
import { createScaleHelper } from "../scene/ScaleHelper";
import { notifyToast } from "../util/Toast";
import "./TriStateCheckboxElement";

function sanitizeFileStem(input: string): string {
    const cleaned = (input || "chip-export").trim().replace(/[<>:"/\\|?*\x00-\x1f]/g, "_");
    return cleaned || "chip-export";
}

function formatMm(value: number): string {
    return `${Math.round(value * 100) / 100}`;
}

@customElement("export-dialog-element")
export class ExportDialogElement extends LitElement {
    @property()
    canvas: Canvas;

    @property()
    exportTitle: string = "";

    @property({ type: Boolean })
    open: boolean = false;

    @property()
    onClose?: () => void;

    @property()
    private densityUnit: ExportDensityUnit = "mm";

    @property({ type: Number })
    private pxPerMm: number = 100;

    @property()
    private densityInputDraft: string = "100";

    @property()
    private format: ExportImageFormat = "jpeg";

    @property({ type: Number })
    private jpegQuality: number = 92;

    @property({ type: Boolean })
    private pngTransparent: boolean = false;

    @property({ type: Boolean })
    private includeAnnotations: boolean = true;

    @property({ type: Boolean })
    private includeGrid: boolean = false;

    @property({ type: Boolean })
    private includeScaleBar: boolean = true;

    @property({ type: Boolean })
    private exporting: boolean = false;

    @property()
    private progress: TiledExportProgress | null = null;

    @property()
    private errorMessage: string = "";

    private abortController: AbortController | null = null;
    private readonly onWindowKeyDown = (evt: KeyboardEvent) => {
        if (!this.open || this.exporting) return;
        if (evt.key === "Escape") {
            evt.preventDefault();
            this.closeDialog();
        }
    };

    connectedCallback(): void {
        super.connectedCallback();
        window.addEventListener("keydown", this.onWindowKeyDown);
    }

    disconnectedCallback(): void {
        window.removeEventListener("keydown", this.onWindowKeyDown);
        if (this.abortController) {
            this.abortController.abort();
            this.abortController = null;
        }
        super.disconnectedCallback();
    }

    protected updated(changed: Map<PropertyKey, unknown>): void {
        super.updated(changed);
        if (changed.has("open") && this.open) {
            this.initializeFromCanvas();
        }
    }

    private getSingleChipMmPerPixel(): number {
        if (!this.canvas) return 0;
        const nodes = this.canvas.getNodes();
        const scaleHelper = createScaleHelper(nodes);
        if (scaleHelper.mode !== "single-chip" || nodes.length !== 1) return 0;
        return nodes[0].chipScale.mmPerPixel * nodes[0].transform.scale;
    }

    private initializeFromCanvas(): void {
        if (!this.canvas) return;
        const rect = this.canvas.getExportRect();
        const nodes = this.canvas.getNodes();
        const viewSettings = this.canvas.getViewSettings();
        const scaleHelper = createScaleHelper(nodes);
        const mmPerPixel = this.getSingleChipMmPerPixel();
        const hasScaledChip = nodes.some(n => Math.abs(n.transform.scale - 1) > CHIP_SCALE_EPSILON);
        this.densityUnit = mmPerPixel > 0 ? "ratio" : "mm";

        const defaultDensity = computeDefaultExportPxPerMm(nodes, rect);
        this.pxPerMm = defaultDensity;
        this.densityInputDraft = formatDensityInputValue(defaultDensity, this.densityUnit, mmPerPixel);
        this.includeAnnotations = true;
        this.includeGrid = !!viewSettings.grid.enabled;
        this.includeScaleBar = !!viewSettings.scaleBar.enabled && scaleHelper.hasPhysicalScale() && !hasScaledChip;
        this.errorMessage = "";
        this.progress = null;
        this.exporting = false;
    }

    private closeDialog(): void {
        if (this.exporting) return;
        this.onClose?.();
    }

    private setDensityUnit(nextUnit: ExportDensityUnit): void {
        if (this.densityUnit === nextUnit || this.exporting) return;
        const mmPerPixel = this.getSingleChipMmPerPixel();
        if (nextUnit === "ratio" && !(mmPerPixel > 0)) return;
        this.densityUnit = nextUnit;
        this.densityInputDraft = formatDensityInputValue(this.pxPerMm, nextUnit, mmPerPixel);
    }

    private applyPxPerMm(nextPxPerMm: number): void {
        if (!Number.isFinite(nextPxPerMm) || nextPxPerMm <= 0) return;
        this.pxPerMm = nextPxPerMm;
        this.densityInputDraft = formatDensityInputValue(nextPxPerMm, this.densityUnit, this.getSingleChipMmPerPixel());
        this.errorMessage = "";
    }

    private onDensityInput(rawValue: string): void {
        this.densityInputDraft = rawValue;
        const parsed = Number(rawValue);
        if (!Number.isFinite(parsed) || parsed <= 0) return;
        if (this.densityUnit === "ratio") {
            const mmPerPixel = this.getSingleChipMmPerPixel();
            if (mmPerPixel > 0) {
                this.pxPerMm = computeSingleChipRatioPxPerMm(mmPerPixel, parsed);
            }
        } else {
            this.pxPerMm = this.densityUnit === "in" ? dpiToPxPerMm(parsed) : parsed;
        }
        this.errorMessage = "";
    }

    private onDensityBlur(): void {
        this.densityInputDraft = formatDensityInputValue(this.pxPerMm, this.densityUnit, this.getSingleChipMmPerPixel());
    }

    private cancelRunningExport(): void {
        if (this.abortController) {
            this.abortController.abort();
        }
    }

    private async startExport(): Promise<void> {
        if (!this.canvas || this.exporting) return;
        const rect: AnnotationCameraRect | null = this.canvas.getExportRect();
        if (!rect) return;

        const dims = computeExportDimensions(rect, this.pxPerMm);
        if (dims.width < 1 || dims.height < 1 || dims.width > MAX_EXPORT_DIMENSION || dims.height > MAX_EXPORT_DIMENSION) {
            return;
        }

        const nodes = this.canvas.getNodes();
        const activeChipName = this.canvas.getActiveNode()?.chip?.listname || this.canvas.getActiveNode()?.chip?.name || "";
        const stem = sanitizeFileStem(this.exportTitle || activeChipName || "chip-export");
        const ext = this.format === "png" ? "png" : "jpg";
        const fileName = `${stem}_${dims.width}x${dims.height}.${ext}`;

        this.abortController = new AbortController();
        this.exporting = true;
        this.errorMessage = "";
        this.progress = {
            phase: "picking",
            downloadedTiles: 0,
            totalTiles: 0,
            completedStrips: 0,
            totalStrips: 1,
            message: "Preparing export...",
        };

        try {
            const result = await runTiledExport({
                rect,
                pxPerMm: this.pxPerMm,
                format: this.format,
                quality: this.jpegQuality,
                transparent: this.format === "png" && this.pngTransparent,
                includeAnnotations: this.includeAnnotations,
                includeGrid: this.includeGrid,
                includeScaleBar: this.includeScaleBar,
                fileName,
                nodes,
                polylines: this.canvas.env.polylines || [],
                texts: this.canvas.env.texts || [],
                viewSettings: this.canvas.getViewSettings(),
                signal: this.abortController.signal,
                onProgress: progress => {
                    this.progress = progress;
                },
            });

            if (result.cancelled) {
                this.exporting = false;
                this.progress = null;
                return;
            }

            const mb = Math.max(0.1, Math.round((result.bytesWritten / (1024 * 1024)) * 10) / 10);
            notifyToast(`Exported ${result.width} × ${result.height} (${mb} MB)`, "copied");
            this.exporting = false;
            this.progress = null;
            this.onClose?.();
        } catch (err) {
            if (err instanceof DOMException && err.name === "AbortError") {
                this.errorMessage = "Export cancelled.";
            } else {
                this.errorMessage = err instanceof Error ? err.message : String(err);
            }
        } finally {
            this.abortController = null;
            this.exporting = false;
            this.progress = null;
        }
    }

    render() {
        if (!this.open || !this.canvas) return html``;

        const rect = this.canvas.getExportRect();
        const nodes = this.canvas.getNodes();
        const scaleHelper = createScaleHelper(nodes);
        const isSingleChip = scaleHelper.mode === "single-chip" && nodes.length === 1;
        const singleNode = isSingleChip ? nodes[0] : null;
        const mmPerPixel = singleNode ? singleNode.chipScale.mmPerPixel * singleNode.transform.scale : 0;
        const effectiveRatio = isSingleChip ? computeSingleChipEffectiveRatio(mmPerPixel, this.pxPerMm) : 0;
        const hasPhysicalScale = nodes.length > 0 && scaleHelper.hasPhysicalScale();
        const hasScaledChip = nodes.some(n => Math.abs(n.transform.scale - 1) > CHIP_SCALE_EPSILON);
        const dims = computeExportDimensions(rect, this.pxPerMm);
        const exceedsMax = dims.width > MAX_EXPORT_DIMENSION || dims.height > MAX_EXPORT_DIMENSION;
        const invalidDims = !rect || dims.width < 1 || dims.height < 1 || exceedsMax;
        const highMpWarning = !exceedsMax && dims.megapixels >= EXPORT_HIGH_MP_WARNING;
        const maxNativePxPerMm = computeMaxNativePxPerMm(nodes, rect);
        const canUseRatio = isSingleChip && mmPerPixel > 0;
        const activeUnit: ExportDensityUnit = (this.densityUnit === "ratio" && !canUseRatio) ? "mm" : this.densityUnit;
        const densityPresets = activeUnit === "ratio" ? [] : computeDensityPresets(maxNativePxPerMm, activeUnit);
        const exceedsNativeDensity = this.pxPerMm > maxNativePxPerMm * 1.015;
        const dpiValue = Math.round(pxPerMmToDpi(this.pxPerMm));
        const pxPerMmDisplay = Math.round(this.pxPerMm * 100) / 100;
        const maxNativeMmDisplay = Math.round(maxNativePxPerMm * 100) / 100;
        const maxNativeDpiDisplay = Math.round(pxPerMmToDpi(maxNativePxPerMm));
        const downloadPct = this.progress && this.progress.totalTiles > 0
            ? Math.min(100, Math.round((this.progress.downloadedTiles / this.progress.totalTiles) * 100))
            : this.progress && this.progress.phase !== "picking"
                ? 100
                : 0;
        const renderPct = this.progress && this.progress.totalStrips > 0
            ? Math.min(100, Math.round((this.progress.completedStrips / this.progress.totalStrips) * 100))
            : 0;

        return html`
            <div class="advanced-chip-overlay export-dialog-overlay">
                <button class="advanced-chip-backdrop" type="button" aria-label="Close export dialog"
                    ?disabled=${this.exporting}
                    @click=${() => this.closeDialog()}></button>
                <section class="advanced-chip-modal export-dialog-modal" role="dialog" aria-modal="true" aria-labelledby="exportModalTitle">
                    <header>
                        <div>
                            <h2 id="exportModalTitle">Export Image</h2>
                            <p>${rect ? `Export View: ${formatMm(dims.widthMm)} × ${formatMm(dims.heightMm)} mm` : "No Export View selected"}</p>
                        </div>
                        <button
                            class="advanced-chip-close"
                            type="button"
                            ?disabled=${this.exporting}
                            aria-label="Close export dialog"
                            @click=${() => this.closeDialog()}
                        >×</button>
                    </header>

                    <div class="export-dialog-body">
                        <div class="export-resolution-banner ${exceedsMax ? "error" : highMpWarning ? "warn" : ""}">
                            <div class="viewSettingsControlRow">
                                <span class="viewSettingsSubLabel">Output Resolution</span>
                                <strong class="export-res-value">
                                    ${dims.width > 0 ? `${dims.width.toLocaleString()} × ${dims.height.toLocaleString()} px` : "—"}
                                </strong>
                            </div>
                            <div class="export-res-meta">
                                <span>${dims.megapixels > 0 ? `${dims.megapixels.toFixed(1)} MP` : "0 MP"}</span>
                                <span>${pxPerMmDisplay} px/mm · ${dpiValue.toLocaleString()} DPI</span>
                                ${isSingleChip ? html`<span>Scale ${formatExportRatioLabel(effectiveRatio)}</span>` : html``}
                            </div>
                        </div>

                        ${exceedsMax ? html`
                            <div class="appModalStatus appModalStatus-error">
                                Dimension exceeds maximum limit (${MAX_EXPORT_DIMENSION.toLocaleString()} px per side). Lower density to export.
                            </div>
                        ` : highMpWarning ? html`
                            <div class="viewSettingsHint">
                                Large image (${dims.megapixels.toFixed(0)} MP): exported via tiled streaming; Chromium browsers can save directly to disk.
                            </div>
                        ` : html``}

                        <div class="viewSettingsSection">
                            <div class="viewSettingsHeaderRow">
                                <span class="viewSettingsTitle">Pixel Density</span>
                                <div class="viewSettingsSegmented" role="group" aria-label="Density unit">
                                    <button
                                        class="${activeUnit === "mm" ? "active" : ""}"
                                        type="button"
                                        ?disabled=${this.exporting}
                                        @click=${() => this.setDensityUnit("mm")}
                                    >px/mm</button>
                                    <button
                                        class="${activeUnit === "in" ? "active" : ""}"
                                        type="button"
                                        title="Pixels per inch (DPI)"
                                        ?disabled=${this.exporting}
                                        @click=${() => this.setDensityUnit("in")}
                                    >DPI</button>
                                    ${canUseRatio ? html`
                                        <button
                                            class="${activeUnit === "ratio" ? "active" : ""}"
                                            type="button"
                                            title="Scale relative to native source image pixels"
                                            ?disabled=${this.exporting}
                                            @click=${() => this.setDensityUnit("ratio")}
                                        >Ratio</button>
                                    ` : html``}
                                </div>
                            </div>
                            <div class="viewSettingsGridControls">
                                <div class="viewSettingsFixedInputRow">
                                    <input
                                        type="number"
                                        min="0.0001"
                                        step="any"
                                        ?disabled=${this.exporting}
                                        .value=${this.densityInputDraft}
                                        @input=${(e: Event) => this.onDensityInput((e.target as HTMLInputElement).value)}
                                        @blur=${() => this.onDensityBlur()}
                                    />
                                    <span>${activeUnit === "ratio" ? "×" : activeUnit === "in" ? "px/in" : "px/mm"}</span>
                                </div>
                                <div class="viewSettingsChipGroup">
                                    ${activeUnit === "ratio" ? SINGLE_CHIP_RATIO_PRESETS.map(ratio => {
                                        const active = effectiveRatio > 0 && Math.abs(effectiveRatio - ratio) / ratio < 0.015;
                                        const label = formatExportRatioLabel(ratio);
                                        return html`
                                            <button
                                                class="viewSettingsStepChip ${active ? "active" : ""}"
                                                type="button"
                                                title=${ratio === 1 ? "Native source image resolution (1:1)" : `Set image ratio to ${label}`}
                                                ?disabled=${this.exporting}
                                                @click=${() => this.applyPxPerMm(computeSingleChipRatioPxPerMm(mmPerPixel, ratio))}
                                            >${label}${ratio === 1 ? " (Max)" : ""}</button>
                                        `;
                                    }) : densityPresets.map(preset => {
                                        const active = Math.abs(this.pxPerMm - preset.pxPerMm) / Math.max(1e-6, preset.pxPerMm) < 0.01;
                                        const unitLabel = activeUnit === "in" ? "DPI" : "px/mm";
                                        const valLabel = preset.value.toLocaleString(undefined, { maximumFractionDigits: 2 });
                                        return html`
                                            <button
                                                class="viewSettingsStepChip ${active ? "active" : ""}"
                                                type="button"
                                                title=${preset.isNativeMax ? "Highest native source chip density (soft ceiling)" : `Set density to ${valLabel} ${unitLabel}`}
                                                ?disabled=${this.exporting}
                                                @click=${() => this.applyPxPerMm(preset.pxPerMm)}
                                            >${valLabel} ${unitLabel}${preset.isNativeMax ? " (Max)" : ""}</button>
                                        `;
                                    })}
                                </div>
                                ${exceedsNativeDensity ? html`
                                    <div class="viewSettingsHint">
                                        Exceeds native source density (${maxNativeMmDisplay.toLocaleString()} px/mm · ${maxNativeDpiDisplay.toLocaleString()} DPI); pixels will be upscaled.
                                    </div>
                                ` : html``}
                            </div>
                        </div>

                        <div class="viewSettingsSection">
                            <div class="viewSettingsHeaderRow">
                                <span class="viewSettingsTitle">Format</span>
                                <div class="viewSettingsSegmented" role="group" aria-label="Image format">
                                    <button
                                        class="${this.format === "jpeg" ? "active" : ""}"
                                        type="button"
                                        ?disabled=${this.exporting}
                                        @click=${() => { this.format = "jpeg"; }}
                                    >JPEG</button>
                                    <button
                                        class="${this.format === "png" ? "active" : ""}"
                                        type="button"
                                        ?disabled=${this.exporting}
                                        @click=${() => { this.format = "png"; }}
                                    >PNG</button>
                                </div>
                            </div>
                            ${this.format === "jpeg" ? html`
                                <div class="viewSettingsControlRow export-quality-row">
                                    <span class="viewSettingsSubLabel">Quality</span>
                                    <input
                                        type="range"
                                        min="60"
                                        max="100"
                                        step="1"
                                        ?disabled=${this.exporting}
                                        .value=${String(this.jpegQuality)}
                                        @input=${(e: Event) => {
                                            this.jpegQuality = Number((e.target as HTMLInputElement).value);
                                        }}
                                    />
                                    <strong>${this.jpegQuality}%</strong>
                                </div>
                            ` : html`
                                <div class="viewSettingsControlRow">
                                    <span class="viewSettingsSubLabel">Transparent background</span>
                                    <tristate-checkbox
                                        .state=${this.pngTransparent ? "all" : "none"}
                                        .disabled=${this.exporting}
                                        .onChange=${(state: "none" | "all") => { this.pngTransparent = state === "all"; }}
                                    ></tristate-checkbox>
                                </div>
                            `}
                        </div>

                        <div class="viewSettingsSection">
                            <div class="viewSettingsHeaderRow">
                                <span class="viewSettingsTitle">Layers</span>
                            </div>
                            <div class="viewSettingsGridControls">
                                <div class="viewSettingsControlRow">
                                    <span class="viewSettingsSubLabel">Annotations (polylines &amp; labels)</span>
                                    <tristate-checkbox
                                        .state=${this.includeAnnotations ? "all" : "none"}
                                        .disabled=${this.exporting}
                                        .onChange=${(state: "none" | "all") => { this.includeAnnotations = state === "all"; }}
                                    ></tristate-checkbox>
                                </div>
                                <div class="viewSettingsControlRow">
                                    <span class="viewSettingsSubLabel">Physical Grid</span>
                                    <tristate-checkbox
                                        .state=${this.includeGrid ? "all" : "none"}
                                        .disabled=${this.exporting}
                                        .onChange=${(state: "none" | "all") => { this.includeGrid = state === "all"; }}
                                    ></tristate-checkbox>
                                </div>
                                <div class="viewSettingsControlRow" title=${hasPhysicalScale ? "Render bottom-left physical scale bar" : "Physical die size is required to render a scale bar"}>
                                    <span class="viewSettingsSubLabel">Physical Scale Bar</span>
                                    <tristate-checkbox
                                        .state=${this.includeScaleBar ? "all" : "none"}
                                        .disabled=${this.exporting || !hasPhysicalScale}
                                        .onChange=${(state: "none" | "all") => { this.includeScaleBar = state === "all"; }}
                                    ></tristate-checkbox>
                                </div>
                                ${hasScaledChip && hasPhysicalScale ? html`
                                    <div class="viewSettingsHint">
                                        Some chips are scaled; physical scale bar reflects 1× world units only.
                                    </div>
                                ` : html``}
                            </div>
                        </div>

                        ${this.exporting && this.progress ? html`
                            <div class="export-progress-box">
                                <div class="export-progress-item">
                                    <div class="viewSettingsControlRow">
                                        <span class="viewSettingsSubLabel">Download</span>
                                        <span class="export-progress-meta">
                                            ${this.progress.totalTiles > 0
                                                ? `${this.progress.downloadedTiles} / ${this.progress.totalTiles} tiles`
                                                : this.progress.phase === "picking" ? "Waiting..." : "No tiles"}
                                        </span>
                                        <strong>${downloadPct}%</strong>
                                    </div>
                                    <div class="export-progress-track">
                                        <div class="export-progress-fill download" style="width: ${downloadPct}%"></div>
                                    </div>
                                </div>
                                <div class="export-progress-item">
                                    <div class="viewSettingsControlRow">
                                        <span class="viewSettingsSubLabel">Render &amp; Encode</span>
                                        <span class="export-progress-meta">${this.progress.completedStrips} / ${this.progress.totalStrips} strips</span>
                                        <strong>${renderPct}%</strong>
                                    </div>
                                    <div class="export-progress-track">
                                        <div class="export-progress-fill render" style="width: ${renderPct}%"></div>
                                    </div>
                                </div>
                            </div>
                        ` : html``}

                        ${this.errorMessage ? html`
                            <div class="appModalStatus appModalStatus-error">${this.errorMessage}</div>
                        ` : html``}
                    </div>

                    <footer>
                        <span>${dims.width > 0 ? `${dims.width.toLocaleString()} × ${dims.height.toLocaleString()} px` : ""}</span>
                        ${this.exporting ? html`
                            <button class="configButton" type="button" @click=${() => this.cancelRunningExport()}>Cancel Export</button>
                        ` : html`
                            <button class="configButton" type="button" @click=${() => this.closeDialog()}>Close</button>
                            <button
                                class="configButton export-submit-btn"
                                type="button"
                                ?disabled=${invalidDims}
                                @click=${() => { void this.startExport(); }}
                            >Export ${this.format.toUpperCase()}</button>
                        `}
                    </footer>
                </section>
            </div>
        `;
    }

    createRenderRoot() {
        return this;
    }
}
