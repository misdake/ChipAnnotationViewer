import { customElement, html, LitElement, property } from 'lit-element';
import { Canvas } from '../Canvas';
import './ColorAlphaElement';
import './NumberInputElement';
import {
    areCanvasViewSettingsEqual,
    BACKGROUND_COLOR_PRESETS,
    CanvasViewSettings,
    createDefaultCanvasViewSettings,
    FIXED_GRID_SPACING_PRESETS_MM,
    GRID_COLOR_PRESETS,
    GridLayer,
    GridSpacingMode,
    GridStyle,
} from '../render/CanvasViewSettings';
import { hexToRgb, rgbToHex } from '../util/Color';
import { createScaleHelper } from '../scene/ScaleHelper';
import {
    formatCleanNumber,
    formatUnitLabel,
    loadPreferredLengthUnit,
    mmToDisplayUnit,
    PhysicalLengthUnit,
    savePreferredLengthUnit,
    subscribeLengthUnit,
} from '../util/PhysicalUnit';

const BACKGROUND_RGB_PRESETS = BACKGROUND_COLOR_PRESETS.map(hexToRgb);
const GRID_RGB_PRESETS = GRID_COLOR_PRESETS.map(hexToRgb);

@customElement('canvas-view-settings-element')
export class CanvasViewSettingsElement extends LitElement {
    @property()
    canvas: Canvas;

    @property({ type: Boolean })
    private open: boolean = false;
    @property()
    private settings: CanvasViewSettings = createDefaultCanvasViewSettings();
    @property()
    private savedDefault: CanvasViewSettings = createDefaultCanvasViewSettings();
    @property({ type: Boolean })
    private justSaved: boolean = false;
    @property({ type: Boolean })
    private hasActiveChip: boolean = false;
    @property({ type: Boolean })
    private activeChipPhysical: boolean = true;
    private savedFeedbackTimer: number = null;
    private lengthUnit: PhysicalLengthUnit = loadPreferredLengthUnit();
    private unsubscribeUnit: (() => void) | null = null;

    private readonly onOutsidePointerDown = (event: PointerEvent) => {
        if (!this.open || this.contains(event.target as Node)) return;
        this.open = false;
    };

    private readonly onWindowKeyDown = (event: KeyboardEvent) => {
        if (this.open && event.key === 'Escape') {
            this.open = false;
        }
    };

    private unsubscribeRender: () => void = null;

    private connectRender(): void {
        if (this.canvas && !this.unsubscribeRender) {
            this.unsubscribeRender = this.canvas.registerAfterRender(() => this.syncChipPhysicalState());
        }
    }

    connectedCallback(): void {
        super.connectedCallback();
        this.connectRender();
        this.lengthUnit = loadPreferredLengthUnit();
        this.unsubscribeUnit = subscribeLengthUnit(unit => {
            if (this.lengthUnit !== unit) {
                this.lengthUnit = unit;
                this.requestUpdate();
            }
        });
        document.addEventListener('pointerdown', this.onOutsidePointerDown);
        window.addEventListener('keydown', this.onWindowKeyDown);
    }

    disconnectedCallback(): void {
        if (this.unsubscribeUnit) {
            this.unsubscribeUnit();
            this.unsubscribeUnit = null;
        }
        document.removeEventListener('pointerdown', this.onOutsidePointerDown);
        window.removeEventListener('keydown', this.onWindowKeyDown);
        if (this.savedFeedbackTimer !== null) {
            window.clearTimeout(this.savedFeedbackTimer);
            this.savedFeedbackTimer = null;
        }
        this.unsubscribeRender?.();
        this.unsubscribeRender = null;
        super.disconnectedCallback();
    }

    private toggleLengthUnit(): void {
        const next: PhysicalLengthUnit = this.lengthUnit === 'mm' ? 'um' : 'mm';
        savePreferredLengthUnit(next);
        this.lengthUnit = next;
        this.requestUpdate();
    }

    protected firstUpdated(_changedProperties: Map<PropertyKey, unknown>): void {
        super.firstUpdated(_changedProperties);
        if (this.canvas) {
            this.settings = this.canvas.getViewSettings();
            this.savedDefault = this.canvas.getSavedDefaultViewSettings();
            this.connectRender();
            this.syncChipPhysicalState();
        }
    }

    private syncChipPhysicalState(): void {
        if (!this.canvas) return;
        const nodes = this.canvas.getNodes();
        const nextHasChip = nodes.length > 0;
        const nextPhysical = nodes.length === 0 ? true : createScaleHelper(nodes).hasPhysicalScale();
        if (this.hasActiveChip !== nextHasChip) this.hasActiveChip = nextHasChip;
        if (this.activeChipPhysical !== nextPhysical) this.activeChipPhysical = nextPhysical;
    }

    private updateSettings(next: CanvasViewSettings): void {
        if (!this.canvas) return;
        this.justSaved = false;
        this.canvas.setViewSettings(next);
        this.settings = this.canvas.getViewSettings();
    }

    private setBackgroundColor(backgroundColor: string): void {
        this.updateSettings({
            ...this.settings,
            backgroundColor,
        });
    }

    private updateGrid(patch: Partial<CanvasViewSettings['grid']>): void {
        this.updateSettings({
            ...this.settings,
            grid: {
                ...this.settings.grid,
                ...patch,
            },
        });
    }

    private resetDefaults(): void {
        this.updateSettings(createDefaultCanvasViewSettings());
    }

    private saveAsDefault(): void {
        if (!this.canvas) return;
        this.savedDefault = this.canvas.saveViewSettingsAsDefault();
        this.justSaved = true;
        if (this.savedFeedbackTimer !== null) {
            window.clearTimeout(this.savedFeedbackTimer);
        }
        this.savedFeedbackTimer = window.setTimeout(() => {
            this.savedFeedbackTimer = null;
            this.justSaved = false;
        }, 1500);
    }

    private toggleOpen(): void {
        if (this.canvas) {
            this.settings = this.canvas.getViewSettings();
            this.savedDefault = this.canvas.getSavedDefaultViewSettings();
            this.syncChipPhysicalState();
        }
        this.open = !this.open;
    }

    render() {
        const s = this.settings;
        const g = s.grid;
        const defaults = createDefaultCanvasViewSettings();
        const hasCustomVisual = g.enabled || s.backgroundColor !== defaults.backgroundColor;
        const isFactoryDefault = areCanvasViewSettingsEqual(s, defaults);
        const matchesSavedDefault = areCanvasViewSettingsEqual(s, this.savedDefault);

        return html`
            <div class="viewSettingsRoot">
                <button
                    class="viewSettingsTrigger ${this.open ? 'open' : ''} ${hasCustomVisual ? 'modified' : ''}"
                    type="button"
                    title="Canvas background, physical grid, and scale bar"
                    aria-expanded=${this.open ? 'true' : 'false'}
                    aria-haspopup="dialog"
                    @click=${() => this.toggleOpen()}
                >
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                        <rect x="3" y="3" width="18" height="18" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/>
                        <path d="M9 3v18M15 3v18M3 9h18M3 15h18" fill="none" stroke="currentColor" stroke-width="1.4"/>
                    </svg>
                    <span>Canvas</span>
                </button>
                ${this.open ? html`
                    <div class="viewSettingsPopover" role="dialog" aria-label="Canvas display settings">
                        <div class="viewSettingsSection">
                            <div class="viewSettingsHeaderRow">
                                <span class="viewSettingsTitle">Background</span>
                            </div>
                            <div class="viewSettingsColorBlock">
                                <coloralpha-element
                                    .presets=${BACKGROUND_RGB_PRESETS}
                                    .showAlpha=${false}
                                    .currentRgb=${hexToRgb(s.backgroundColor)}
                                    .setRgb=${(rgb: number) => this.setBackgroundColor(rgbToHex(rgb))}
                                ></coloralpha-element>
                            </div>
                        </div>

                        <div class="viewSettingsSection">
                            <div class="viewSettingsHeaderRow">
                                <label class="viewSettingsCheckboxLabel">
                                    <input
                                        type="checkbox"
                                        .checked=${g.enabled}
                                        @change=${(e: Event) => this.updateGrid({ enabled: (e.target as HTMLInputElement).checked })}
                                    />
                                    <span class="viewSettingsTitle">Physical Grid</span>
                                </label>
                            </div>

                            ${g.enabled ? html`
                                <div class="viewSettingsGridControls">
                                    <div class="viewSettingsControlRow">
                                        <span class="viewSettingsSubLabel">Layer</span>
                                        <div class="viewSettingsSegmented">
                                            ${(['background', 'foreground'] as GridLayer[]).map(layer => html`
                                                <button
                                                    type="button"
                                                    class=${g.layer === layer ? 'active' : ''}
                                                    @click=${() => this.updateGrid({ layer })}
                                                >${layer === 'background' ? 'Back' : 'Front'}</button>
                                            `)}
                                        </div>
                                    </div>

                                    <div class="viewSettingsControlRow">
                                        <span class="viewSettingsSubLabel">Style</span>
                                        <div class="viewSettingsSegmented">
                                            ${(['solid', 'dashed', 'dots'] as GridStyle[]).map(style => html`
                                                <button
                                                    type="button"
                                                    class=${g.style === style ? 'active' : ''}
                                                    @click=${() => this.updateGrid({ style })}
                                                >${style === 'solid' ? 'Solid' : style === 'dashed' ? 'Dashed' : 'Dots'}</button>
                                            `)}
                                        </div>
                                    </div>

                                    <div class="viewSettingsControlRow">
                                        <span class="viewSettingsSubLabel">Spacing</span>
                                        <div class="viewSettingsSegmented">
                                            ${(['auto', 'fixed'] as GridSpacingMode[]).map(mode => html`
                                                <button
                                                    type="button"
                                                    class=${g.spacingMode === mode ? 'active' : ''}
                                                    @click=${() => this.updateGrid({ spacingMode: mode })}
                                                >${mode === 'auto' ? 'Auto' : 'Fixed'}</button>
                                            `)}
                                        </div>
                                    </div>

                                    ${g.spacingMode === 'fixed' ? html`
                                        <div class="viewSettingsFixedBlock">
                                            <div class="viewSettingsChipGroup">
                                                ${FIXED_GRID_SPACING_PRESETS_MM.map(step => html`
                                                    <button
                                                        type="button"
                                                        class="viewSettingsStepChip ${Math.abs(g.fixedSpacingMm - step) < 1e-9 ? 'active' : ''}"
                                                        @click=${() => this.updateGrid({ fixedSpacingMm: step })}
                                                    >${formatCleanNumber(mmToDisplayUnit(step, this.lengthUnit), 4)}</button>
                                                `)}
                                            </div>
                                            <div class="viewSettingsFixedInputRow">
                                                <number-input
                                                    .value=${g.fixedSpacingMm}
                                                    .physicalUnit=${this.lengthUnit}
                                                    .min=${0.001}
                                                    .max=${10000}
                                                    .emptyFallback=${'revert'}
                                                    .compact=${true}
                                                    .inputWidth=${84}
                                                    .ariaLabelText=${`Grid spacing in ${formatUnitLabel(this.lengthUnit)}`}
                                                    .onChange=${(v: number) => {
                                                        if (Number.isFinite(v) && v > 0) this.updateGrid({ fixedSpacingMm: v });
                                                    }}
                                                ></number-input>
                                                <button
                                                    type="button"
                                                    class="viewSettingsUnitToggle"
                                                    title="Click to switch mm / μm (or type e.g. 500um / 0.5mm directly)"
                                                    aria-label="Toggle grid spacing unit between mm and μm"
                                                    @click=${() => this.toggleLengthUnit()}
                                                >${formatUnitLabel(this.lengthUnit)}</button>
                                            </div>
                                        </div>
                                    ` : html``}

                                    <div class="viewSettingsControlRow">
                                        <label class="viewSettingsCheckboxLabel small">
                                            <input
                                                type="checkbox"
                                                .checked=${g.showSubgrid}
                                                @change=${(e: Event) => this.updateGrid({ showSubgrid: (e.target as HTMLInputElement).checked })}
                                            />
                                            <span>Subgrid lines</span>
                                        </label>
                                    </div>

                                    <div class="viewSettingsColorBlock">
                                        <span class="viewSettingsSubLabel">Color &amp; Opacity</span>
                                        <coloralpha-element
                                            .presets=${GRID_RGB_PRESETS}
                                            .showAlpha=${true}
                                            .minAlpha=${13}
                                            .maxAlpha=${255}
                                            .currentRgb=${hexToRgb(g.color)}
                                            .currentAlpha=${Math.max(13, Math.min(255, Math.round(g.opacity * 255)))}
                                            .setRgb=${(rgb: number) => this.updateGrid({ color: rgbToHex(rgb) })}
                                            .setAlpha=${(alpha: number) => this.updateGrid({ opacity: alpha / 255 })}
                                        ></coloralpha-element>
                                    </div>
                                </div>
                            ` : html``}
                        </div>

                        <div class="viewSettingsSection">
                            <div class="viewSettingsHeaderRow">
                                <label class="viewSettingsCheckboxLabel">
                                    <input
                                        type="checkbox"
                                        .checked=${s.scaleBar.enabled}
                                        @change=${(e: Event) => this.updateSettings({
                                            ...s,
                                            scaleBar: { enabled: (e.target as HTMLInputElement).checked },
                                        })}
                                    />
                                    <span class="viewSettingsTitle">Scale Bar</span>
                                </label>
                            </div>
                            ${this.hasActiveChip && !this.activeChipPhysical ? html`
                                <div class="viewSettingsHint">Hidden: current chip has no dieSize (using fallback scale).</div>
                            ` : html``}
                        </div>

                        <div class="viewSettingsFooter">
                            <button
                                type="button"
                                class="viewSettingsResetBtn"
                                ?disabled=${isFactoryDefault}
                                title="Reset current session to built-in defaults"
                                @click=${() => this.resetDefaults()}
                            >
                                Reset
                            </button>
                            <button
                                type="button"
                                class="viewSettingsSaveDefaultBtn ${this.justSaved ? 'saved' : ''}"
                                ?disabled=${matchesSavedDefault && !this.justSaved}
                                title="Save current canvas settings as startup default"
                                @click=${() => this.saveAsDefault()}
                            >
                                ${this.justSaved ? 'Saved' : 'Save as default'}
                            </button>
                        </div>
                    </div>
                ` : html``}
            </div>
        `;
    }

    createRenderRoot() {
        return this;
    }
}
