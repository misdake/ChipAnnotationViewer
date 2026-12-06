import { customElement, html, LitElement, property } from 'lit-element';
import { Canvas } from '../Canvas';
import {
    BACKGROUND_COLOR_PRESETS,
    CanvasViewSettings,
    createDefaultCanvasViewSettings,
    FIXED_GRID_SPACING_PRESETS_MM,
    GRID_COLOR_PRESETS,
    GridLayer,
    GridSpacingMode,
    GridStyle,
} from '../render/CanvasViewSettings';

@customElement('canvas-view-settings-element')
export class CanvasViewSettingsElement extends LitElement {
    @property()
    canvas: Canvas;

    @property({ type: Boolean })
    private open: boolean = false;
    @property()
    private settings: CanvasViewSettings = createDefaultCanvasViewSettings();
    @property({ type: Boolean })
    private hasActiveChip: boolean = false;
    @property({ type: Boolean })
    private activeChipPhysical: boolean = true;

    private readonly onOutsidePointerDown = (event: PointerEvent) => {
        if (!this.open || this.contains(event.target as Node)) return;
        this.open = false;
    };

    private readonly onWindowKeyDown = (event: KeyboardEvent) => {
        if (this.open && event.key === 'Escape') {
            this.open = false;
        }
    };

    connectedCallback(): void {
        super.connectedCallback();
        document.addEventListener('pointerdown', this.onOutsidePointerDown);
        window.addEventListener('keydown', this.onWindowKeyDown);
    }

    disconnectedCallback(): void {
        document.removeEventListener('pointerdown', this.onOutsidePointerDown);
        window.removeEventListener('keydown', this.onWindowKeyDown);
        super.disconnectedCallback();
    }

    protected firstUpdated(_changedProperties: Map<PropertyKey, unknown>): void {
        super.firstUpdated(_changedProperties);
        if (this.canvas) {
            this.settings = this.canvas.getViewSettings();
            this.canvas.registerAfterRender(() => this.syncChipPhysicalState());
            this.syncChipPhysicalState();
        }
    }

    private syncChipPhysicalState(): void {
        if (!this.canvas) return;
        const node = this.canvas.getActiveNode();
        const nextHasChip = !!node;
        const nextPhysical = node ? node.chipScale.isPhysical : true;
        if (this.hasActiveChip !== nextHasChip) this.hasActiveChip = nextHasChip;
        if (this.activeChipPhysical !== nextPhysical) this.activeChipPhysical = nextPhysical;
    }

    private updateSettings(next: CanvasViewSettings): void {
        if (!this.canvas) return;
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

    private toggleOpen(): void {
        if (this.canvas) {
            this.settings = this.canvas.getViewSettings();
            this.syncChipPhysicalState();
        }
        this.open = !this.open;
    }

    render() {
        const s = this.settings;
        const g = s.grid;
        const defaults = createDefaultCanvasViewSettings();
        const hasCustomVisual = g.enabled || s.backgroundColor !== defaults.backgroundColor;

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
                                <span class="viewSettingsValue">${s.backgroundColor.toUpperCase()}</span>
                            </div>
                            <div class="viewSettingsSwatchRow">
                                ${BACKGROUND_COLOR_PRESETS.map(color => html`
                                    <button
                                        type="button"
                                        class="viewSettingsSwatch ${s.backgroundColor === color ? 'selected' : ''}"
                                        style="background: ${color}"
                                        title=${color}
                                        aria-label="Background color ${color}"
                                        @click=${() => this.setBackgroundColor(color)}
                                    ></button>
                                `)}
                                <label class="viewSettingsColorPickerLabel" title="Custom background color">
                                    <input
                                        type="color"
                                        class="viewSettingsColorPicker"
                                        .value=${s.backgroundColor}
                                        @input=${(e: Event) => this.setBackgroundColor((e.target as HTMLInputElement).value)}
                                    />
                                </label>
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
                                                    >${step}</button>
                                                `)}
                                            </div>
                                            <div class="viewSettingsFixedInputRow">
                                                <input
                                                    type="number"
                                                    min="0.001"
                                                    max="10000"
                                                    step="any"
                                                    .value=${String(g.fixedSpacingMm)}
                                                    aria-label="Grid spacing in millimeters"
                                                    @change=${(e: Event) => {
                                                        const v = Number((e.target as HTMLInputElement).value);
                                                        if (Number.isFinite(v) && v > 0) this.updateGrid({ fixedSpacingMm: v });
                                                    }}
                                                />
                                                <span>mm</span>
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

                                    <div class="viewSettingsControlRow">
                                        <span class="viewSettingsSubLabel">Color</span>
                                        <div class="viewSettingsSwatchRow compact">
                                            ${GRID_COLOR_PRESETS.map(color => html`
                                                <button
                                                    type="button"
                                                    class="viewSettingsSwatch ${g.color === color ? 'selected' : ''}"
                                                    style="background: ${color}"
                                                    title=${color}
                                                    aria-label="Grid color ${color}"
                                                    @click=${() => this.updateGrid({ color })}
                                                ></button>
                                            `)}
                                            <label class="viewSettingsColorPickerLabel" title="Custom grid color">
                                                <input
                                                    type="color"
                                                    class="viewSettingsColorPicker"
                                                    .value=${g.color}
                                                    @input=${(e: Event) => this.updateGrid({ color: (e.target as HTMLInputElement).value })}
                                                />
                                            </label>
                                        </div>
                                    </div>

                                    <div class="viewSettingsControlRow">
                                        <span class="viewSettingsSubLabel">Opacity</span>
                                        <div class="viewSettingsOpacityRow">
                                            <input
                                                type="range"
                                                min="5"
                                                max="100"
                                                .value=${String(Math.round(g.opacity * 100))}
                                                @input=${(e: Event) => this.updateGrid({ opacity: Number((e.target as HTMLInputElement).value) / 100 })}
                                            />
                                            <span>${Math.round(g.opacity * 100)}%</span>
                                        </div>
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
                            <button type="button" class="viewSettingsResetBtn" @click=${() => this.resetDefaults()}>
                                Reset defaults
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
