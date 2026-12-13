import { customElement, html, LitElement, property } from 'lit-element';
import { Annotation } from '../data/Annotation';
import { ChipContent } from '../data/Chip';
import { Canvas } from '../Canvas';
import { ClientApi } from '../data/ClientApi';
import { recentUpdatesIcon } from '../util/Icons';
import { notifyToast, ToastKind } from '../util/Toast';
import { AppModal, AppModalContext } from '../util/AppModal';
import { Selection, SelectType } from '../scene/Selection';
import { DrawablePolyline } from '../editable/DrawablePolyline';
import { DrawableText } from '../editable/DrawableText';
import { Drawable } from '../editable/Drawable';
import { AABB } from '../util/AABB';

type ShareFocusMode = 'none' | 'annotation' | 'selection' | 'view';

@customElement('title-element')
export class TitleElement extends LitElement {
    private static readonly SHARE_FOCUS_STORAGE_KEY = 'chipannotation-share-focus-mode';
    @property()
    chipContent: ChipContent;
    @property()
    annotation: Annotation;
    @property()
    canvas: Canvas;
    @property()
    onOpenRecentUpdates: () => void;
    @property()
    onUserChange: (userId: number, userName: string) => void;

    @property()
    userName: string;
    @property()
    menuOpen: boolean = false;

    userId: number;
    private readonly closeUserMenuOnOutsideClick = (event: PointerEvent) => {
        if (!this.menuOpen || this.contains(event.target as Node)) return;
        this.menuOpen = false;
        this.hideControlsHint();
    };
    private readonly onOpenShareEvent = () => {
        this.openShareModal();
    };

    private hideControlsHint() {
        document.getElementById('hint')?.classList.remove('visible');
    }

    private toggleControlsHint() {
        const toggle = this.querySelector('#hintToggle') as HTMLButtonElement;
        const hint = document.getElementById('hint');
        if (!toggle || !hint) return;
        const show = !hint.classList.contains('visible');
        hint.classList.toggle('visible', show);
        toggle.setAttribute('aria-expanded', String(show));
        if (!show) return;
        const rect = toggle.getBoundingClientRect();
        const hintRect = hint.getBoundingClientRect();
        hint.style.top = `${Math.max(8, Math.min(window.innerHeight - hintRect.height - 8, rect.bottom + 8))}px`;
        hint.style.left = `${Math.min(window.innerWidth - hintRect.width - 8, Math.max(8, rect.right - hintRect.width))}px`;
    }

    connectedCallback(): void {
        super.connectedCallback();
        window.addEventListener('message', this.onLoginMessage);
        window.addEventListener('storage', this.onLoginStorage);
        window.addEventListener('chipannotation-open-share', this.onOpenShareEvent);
        document.addEventListener('pointerdown', this.closeUserMenuOnOutsideClick);
    }

    disconnectedCallback(): void {
        document.removeEventListener('pointerdown', this.closeUserMenuOnOutsideClick);
        window.removeEventListener('chipannotation-open-share', this.onOpenShareEvent);
        this.hideControlsHint();
        window.removeEventListener('message', this.onLoginMessage);
        window.removeEventListener('storage', this.onLoginStorage);
        super.disconnectedCallback();
    }
    private toast(message: string, kind: ToastKind = "success") {
        notifyToast(message, kind);
    }

    private getLogin() {
        ClientApi.getCurrentLogin().then(({userName, userId}) => {
            this.userName = userName;
            this.userId = userId;
            if (this.onUserChange) this.onUserChange(userId || 0, userName || '');
        }).catch(e => {
            console.warn('getCurrentLogin error:', e);
            this.toast('Could not check login status', 'warning');
        });
    }

    protected firstUpdated(_changedProperties: Map<PropertyKey, unknown>): void {
        super.firstUpdated(_changedProperties);

        this.getLogin();

    }

    private readonly onLoginMessage = (event: MessageEvent) => {
        if (event.data?.type === 'chipannotation-login-done' && ClientApi.storeLoginToken(event)) {
            this.getLogin();
            ClientApi.closeAllLoginTabs();
        }
    };

    private readonly onLoginStorage = (event: StorageEvent) => {
        if (event.key !== 'chipannotation-token') return;
        this.getLogin();
        ClientApi.closeAllLoginTabs();
    };

    private onClickLogin() {
        ClientApi.openLoginTab();
    }
    private onClickLogout() {
        ClientApi.logout().then(() => {
            this.userName = '';
            this.userId = 0;
            this.menuOpen = false;
            if (this.onUserChange) this.onUserChange(0, '');
            this.requestUpdate();
        });
    }
    private toggleUserMenu() {
        this.menuOpen = !this.menuOpen;
        if (!this.menuOpen) this.hideControlsHint();
        this.requestUpdate();
    }

    private createShareUrl(focusMode: ShareFocusMode, selectionBounds: AABB, viewBounds: AABB): string {
        const url = new URL(window.location.href);
        url.search = '';
        url.hash = '';
        if (this.chipContent?.name && (!this.annotation?.aid || (this.annotation.chips?.length === 1 &&
            this.annotation.chips[0] === this.chipContent.name))) url.searchParams.set('chip', this.chipContent.name);
        if (this.annotation && this.annotation.aid > 0) {
            url.searchParams.set('annotation', String(this.annotation.aid));
            if (focusMode === 'annotation') url.searchParams.set('focus', 'annotation');
        }
        const bounds = focusMode === 'selection' ? selectionBounds : focusMode === 'view' ? viewBounds : null;
        if (bounds) {
            url.searchParams.set('focus', focusMode);
            url.searchParams.set('bounds', [bounds.x1, bounds.y1, bounds.x2, bounds.y2]
                .map(value => Number(value.toFixed(4)).toString()).join(','));
        }
        return url.toString();
    }

    private getSelectedAnnotationBounds(): AABB {
        if (!this.annotation || this.annotation.aid <= 0) return null;
        const selected = Selection.getSelected();
        let drawables: Drawable[] = [];
        if (selected.type === SelectType.POLYLINE || selected.type === SelectType.POLYLINE_CREATE
            || selected.type === SelectType.TEXT || selected.type === SelectType.TEXT_CREATE) {
            drawables = [selected.item as DrawablePolyline | DrawableText];
        } else if (selected.type === SelectType.MULTIPLE) {
            drawables = (selected.item || []).filter(item => item instanceof DrawablePolyline || item instanceof DrawableText);
        }
        if (!drawables.length || !this.canvas) return null;
        const bounds = this.canvas.getDrawablesAABB(drawables);
        if (!bounds) return null;
        return [bounds.x1, bounds.y1, bounds.x2, bounds.y2].every(Number.isFinite) ? bounds : null;
    }

    private openShareModal() {
        this.menuOpen = false;
        this.hideControlsHint();
        const hasAnnotation = !!this.annotation && this.annotation.aid > 0;
        const selectionBounds = this.getSelectedAnnotationBounds();
        const viewBounds = this.canvas && this.chipContent ? this.canvas.getVisibleAABB() : null;
        let storedMode: string = null;
        try { storedMode = localStorage.getItem(TitleElement.SHARE_FOCUS_STORAGE_KEY); } catch { /* storage disabled */ }
        let focusMode: ShareFocusMode = storedMode === 'annotation' || storedMode === 'selection' || storedMode === 'view'
            ? storedMode : 'none';
        if ((focusMode === 'annotation' && !hasAnnotation)
            || (focusMode === 'selection' && !selectionBounds)
            || (focusMode === 'view' && !viewBounds)) focusMode = 'none';
        const updateUrl = () => {
            const input = document.getElementById('shareUrlInput') as HTMLTextAreaElement;
            if (input) input.value = this.createShareUrl(focusMode, selectionBounds, viewBounds);
        };
        AppModal.open({
            title: 'Share',
            ariaLabel: 'Share current view',
            primaryText: 'Copy',
            cancelText: 'Close',
            body: html`
                <div class="shareConfig">
                    <span class="shareFocusLabel" id="shareFocusLabel">Open behavior</span>
                    <div class="shareFocusOptions" role="radiogroup" aria-labelledby="shareFocusLabel"
                        @change=${(event: Event) => {
                            focusMode = (event.target as HTMLInputElement).value as ShareFocusMode;
                            try { localStorage.setItem(TitleElement.SHARE_FOCUS_STORAGE_KEY, focusMode); } catch { /* storage disabled */ }
                            updateUrl();
                        }}>
                        <label class="shareFocusOption">
                            <input type="radio" name="shareFocusMode" value="none" .checked=${focusMode === 'none'}>
                            <span>No extra focus</span>
                        </label>
                        <label class="shareFocusOption ${!hasAnnotation ? 'disabled' : ''}">
                            <input type="radio" name="shareFocusMode" value="annotation"
                                .checked=${focusMode === 'annotation'} ?disabled=${!hasAnnotation}>
                            <span>Focus annotation${!hasAnnotation ? html` <span class="shareFocusUnavailableReason">(No annotation selected)</span>` : ''}</span>
                        </label>
                        <label class="shareFocusOption ${!selectionBounds ? 'disabled' : ''}">
                            <input type="radio" name="shareFocusMode" value="selection"
                                .checked=${focusMode === 'selection'} ?disabled=${!selectionBounds}>
                            <span>Focus selected annotation${!selectionBounds ? html` <span class="shareFocusUnavailableReason">(${hasAnnotation ? 'No polyline or text selected' : 'No annotation selected'})</span>` : ''}</span>
                        </label>
                        <label class="shareFocusOption ${!viewBounds ? 'disabled' : ''}">
                            <input type="radio" name="shareFocusMode" value="view"
                                .checked=${focusMode === 'view'} ?disabled=${!viewBounds}>
                            <span>Focus current view${!viewBounds ? html` <span class="shareFocusUnavailableReason">(No chip loaded)</span>` : ''}</span>
                        </label>
                    </div>
                    <textarea id="shareUrlInput" rows="3" wrap="soft" readonly spellcheck="false"
                        .value=${this.createShareUrl(focusMode, selectionBounds, viewBounds)} aria-label="Share URL"></textarea>
                </div>
            `,
            onSubmit: context => this.copyShareUrl(context),
        });
    }

    private async copyShareUrl(context: AppModalContext): Promise<boolean> {
        const input = document.getElementById('shareUrlInput') as HTMLTextAreaElement;
        if (!input) {
            context.setStatus('Could not find the share URL.', 'error');
            return false;
        }
        context.setPrimaryText('Copying...');
        try {
            if (!navigator.clipboard || !navigator.clipboard.writeText) throw new Error('Clipboard API unavailable');
            await navigator.clipboard.writeText(input.value);
            this.toast('Link copied', 'copied');
            return true;
        } catch (clipboardError) {
            try {
                input.focus({preventScroll: true});
                input.select();
                if (document.execCommand('copy')) {
                    this.toast('Link copied', 'copied');
                    return true;
                }
            } catch (fallbackError) {
                console.warn('Could not copy share URL', clipboardError, fallbackError);
            }
            context.setPrimaryText('Copy');
            context.setStatus('Clipboard permission was denied. Please copy the selected URL manually.', 'error');
            return false;
        }
    }

    private openChangelogModal() {
        this.menuOpen = false;
        this.hideControlsHint();
        AppModal.open({
            title: 'Changelog',
            ariaLabel: 'Application changelog',
            primaryText: 'Close',
            showCancel: false,
            body: html`
                <div class="changelog" aria-label="Changes since version 3.0">
                    <details class="changelogRelease" open>
                        <summary>
                            <span>4.1.0</span>
                            <span class="changelogCurrent">Current</span>
                            <time datetime="2026-12-13">2026-12-13</time>
                        </summary>
                        <ul>
                            <li>Rotate text annotations in 90° steps (0°, 90°, 180°, 270°) in both the canvas and high-resolution exports.</li>
                            <li>Choose a 9-point anchor for text annotations to control the pivot for rotation, resizing, and multiline alignment without shifting the current text position.</li>
                            <li>Fixed box selection cancelling immediately when started while another item is already selected.</li>
                        </ul>
                    </details>
                    <details class="changelogRelease" open>
                        <summary>
                            <span>4.0.1</span>
                            <time datetime="2026-12-12">2026-12-12</time>
                        </summary>
                        <ul>
                            <li>Masked Out and Annotations now default to on in Chip mode. Both stay visible while you draw or move a mask, then return to your settings.</li>
                            <li>Updated the JPEG and PNG export buttons to match other dialogs.</li>
                        </ul>
                    </details>
                    <details class="changelogRelease" open>
                        <summary>
                            <span>4.0.0</span>
                            <time datetime="2026-12-12">2026-12-12</time>
                        </summary>
                        <ul>
                            <li>Arrange multiple chips in one annotation. Move, scale, rotate, mirror, and reorder each chip independently.</li>
                            <li>Draw masks to show only the parts of each chip you need.</li>
                            <li>Choose which chips list an annotation. Its link and comments stay the same when the layout changes.</li>
                            <li>Measure in physical units with a configurable grid and scale bar.</li>
                            <li>Set separate frames for the opening view and image export.</li>
                            <li>Export high-resolution JPEG or PNG images with optional annotations, grid, and scale bar.</li>
                        </ul>
                    </details>
                    <details class="changelogRelease" open>
                        <summary>
                            <span>3.7.0</span>
                            <time datetime="2026-11-20">2026-11-20</time>
                        </summary>
                        <ul>
                            <li>Added type filters to the recent updates dialog.</li>
                            <li>Fixed the box-selection border width.</li>
                            <li>Comment entries in recent updates now show the chip name alongside the annotation title.</li>
                        </ul>
                    </details>
                    <details class="changelogRelease" open>
                        <summary>
                            <span>3.6.0</span>
                            <time datetime="2026-10-11">2026-10-11</time>
                        </summary>
                        <ul>
                            <li>Text annotations recognize @chip[chip], @annotation[chip](id) and legacy @map/@comment references and render them as clickable links.</li>
                            <li>Polished the chip picker and recent updates dialog.</li>
                            <li>Recent updates are grouped by local day and now list new comments; clicking a comment navigates to it and opens its comments panel.</li>
                        </ul>
                    </details>
                    <details class="changelogRelease" open>
                        <summary>
                            <span>3.5.0</span>
                            <time datetime="2026-09-09">2026-09-09</time>
                        </summary>
                        <ul>
                            <li>Share links can now focus a selected polyline or text annotation, with clearer reasons when a focus option is unavailable.</li>
                            <li>Grouped adjacent chips by vendor, type, and family in both the quick picker and Open Chip browser.</li>
                        </ul>
                    </details>
                    <details class="changelogRelease">
                        <summary>
                            <span>3.4.0</span>
                            <time datetime="2026-08-25">2026-08-25</time>
                        </summary>
                        <ul>
                            <li>Added an in-app changelog to the user menu.</li>
                            <li>Improved long share-link display and restored links that reopen the focused annotation.</li>
                            <li>Highlighted chip-image credit and source links with a clearer attribution group.</li>
                        </ul>
                    </details>
                    <details class="changelogRelease">
                        <summary>
                            <span>3.3.0</span>
                            <time datetime="2026-08-23">2026-08-23</time>
                        </summary>
                        <ul>
                            <li>Added share links with a more reliable copy flow.</li>
                            <li>Added selection and box-focus controls, plus share links that reopen the current view or selected geometry.</li>
                            <li>Read-only mode can select and measure annotations.</li>
                            <li>Added temporary chip measurements, with correctly formatted die-area units.</li>
                            <li>Refined responsive canvas tools, selection interactions, and chip-picker scrolling.</li>
                            <li>Browser back and forward navigation now follows chip and annotation changes.</li>
                        </ul>
                    </details>
                    <details class="changelogRelease">
                        <summary>
                            <span>3.2.0</span>
                            <time datetime="2026-08-01">2026-08-01</time>
                        </summary>
                        <ul>
                            <li>Chip details and annotation lists now load in parallel when switching chips.</li>
                            <li>Annotation contents preload with the list, then safely revalidate on selection.</li>
                            <li>Comment pages keep their state in the URL hash and render login state and titles immediately.</li>
                            <li>The RSS shortcut now points to the daily update feed.</li>
                            <li>Production API configuration is now tracked for reliable CI and GitHub Pages builds.</li>
                        </ul>
                    </details>
                    <details class="changelogRelease">
                        <summary>
                            <span>3.1.0</span>
                            <time datetime="2026-08-01">2026-08-01</time>
                        </summary>
                        <ul>
                            <li>Refined the chip and annotation selector controls.</li>
                            <li>Improved cross-origin login token handling.</li>
                            <li>The quick chip list now shows all chips, filters as you type, and opens chips with one click.</li>
                            <li>Legacy comment links now resolve through the current comment endpoint.</li>
                            <li>Added Recent Updates backed by the server feed.</li>
                            <li>Fixed advanced-browser overflow.</li>
                            <li>Added GitHub Pages deployment and the MIT license.</li>
                        </ul>
                    </details>
                    <details class="changelogRelease">
                        <summary>
                            <span>3.0.0</span>
                            <time datetime="2026-07-09">2026-07-09</time>
                        </summary>
                        <ul>
                            <li>Migrated annotations and authentication to the new server API.</li>
                            <li>Introduced a responsive editor workspace with read-only navigation and an advanced chip browser.</li>
                            <li>Added modal-based annotation creation, upgraded editing actions, and unsaved-change protection.</li>
                            <li>Added multiline text editing, foldable color controls, editable hex colors, and packed RGBA storage.</li>
                            <li>Versioned the annotation JSON format for future data upgrades.</li>
                            <li>Added annotation undo and redo history.</li>
                            <li>Added global chip information, image credits, tile caching, and seamless image tiles.</li>
                            <li>Added chip and annotation comments, including an embedded panel and real-time updates.</li>
                            <li>Added clearer network feedback, editor hints, and a controls guide.</li>
                        </ul>
                    </details>
                </div>
            `,
            onSubmit: () => true,
        });
    }

    private openRecentUpdates() {
        if (this.onOpenRecentUpdates) {
            this.onOpenRecentUpdates();
            return;
        }
        window.dispatchEvent(new CustomEvent('chipannotation-open-recent-updates'));
    }

    render() {
        const projectLinks = html`
            <div class="userMenuLinks" aria-label="Project links">
                <a href="https://github.com/misdake/ChipAnnotationViewer" target="_blank" rel="noopener" title="GitHub" aria-label="GitHub"><img src="res/github.png" alt=""></a>
                <a href="https://x.com/rSkip" target="_blank" rel="noopener" title="@rSkip" aria-label="@rSkip"><img src="res/x.svg" alt=""></a>
                <a href="https://rgbuv.xyz/chipannotation3/rss/daily.xml" target="_blank" rel="noopener" title="RSS" aria-label="RSS"><img src="res/rss.png" alt=""></a>
            </div>`;
        const loginControl = html`
            <div class="userMenu">
                <div class="userMenuRow">
                    ${this.userId > 0 ? html`` : html`
                        <button id="userLoginButton" type="button" @click="${this.onClickLogin}">Login</button>`}
                    <button class="userMenuToggle" @click="${this.toggleUserMenu}" aria-label="User menu" aria-expanded=${this.menuOpen}>
                        ${this.userId > 0 ? html`<span class="userMenuName">${this.userName}</span>` : html``}
                        <span class="userMenuArrow" aria-hidden="true">▾</span>
                    </button>
                </div>
                <div class="userMenuDropdown" ?hidden=${!this.menuOpen}>
                    ${this.userId > 0 ? html`<button id="userLogoutInline" type="button" @click="${this.onClickLogout}">Logout</button>` : html``}
                    <button id="shareViewButton" type="button" @click=${() => this.openShareModal()}>Share</button>
                    <button id="hintToggle" type="button" aria-describedby="hint" aria-expanded="false" @click=${this.toggleControlsHint}>Controls</button>
                    <button id="changelogButton" type="button" @click=${() => this.openChangelogModal()}>Changelog</button>
                    ${projectLinks}
                </div>
            </div>`;

        return html`
            <div class="recentUpdatesCell">
                <button class="topBarIconButton recentUpdatesButton" title="Recent updates" aria-label="Recent updates" @click=${() => this.openRecentUpdates()}>${recentUpdatesIcon}<span>Recent</span></button>
            </div>
            <div class="loginInput">
                <div id="loginMenu" class="loginControl">${loginControl}</div>
            </div>
        `;
    }

    createRenderRoot() {
        return this;
    }

}
