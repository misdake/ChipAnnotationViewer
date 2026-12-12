export type ScaleMode = 'single-chip' | 'multi-chip';

export interface ScaleHelperCapabilities {
    readonly mode: ScaleMode;
    readonly showActualSize: boolean;
    readonly showPixelScaleText: boolean;
    readonly snapPixelPowers: boolean;
}

export interface ScaleHelperNodeInfo {
    readonly chipScale: {
        readonly isPhysical: boolean;
        readonly mmPerPixel: number;
    };
    readonly transform: {
        readonly scale: number;
    };
}

export interface WheelScaleEvent {
    readonly deltaX: number;
    readonly deltaY: number;
    readonly deltaMode?: number;
    readonly ctrlKey?: boolean;
}

export function isDiscreteWheelEvent(event: WheelScaleEvent): boolean {
    if (!event || event.ctrlKey) return false;
    if (event.deltaX !== 0 || event.deltaY === 0 || !Number.isFinite(event.deltaY)) return false;
    return event.deltaMode === 1 || Math.abs(event.deltaY) >= 50;
}

export class SceneScaleHelper {
    public readonly mode: ScaleMode;
    public readonly capabilities: ScaleHelperCapabilities;
    private readonly nodes: readonly ScaleHelperNodeInfo[];
    private readonly pixelToWorldScale: number | null;

    public constructor(nodes: readonly ScaleHelperNodeInfo[]) {
        this.nodes = nodes || [];
        if (this.nodes.length === 1) {
            const node = this.nodes[0];
            const ratio = node.chipScale.mmPerPixel * node.transform.scale;
            this.pixelToWorldScale = Number.isFinite(ratio) && ratio > 0 ? ratio : 1;
            this.mode = 'single-chip';
            this.capabilities = {
                mode: 'single-chip',
                showActualSize: true,
                showPixelScaleText: true,
                snapPixelPowers: true,
            };
        } else {
            this.pixelToWorldScale = null;
            this.mode = 'multi-chip';
            this.capabilities = {
                mode: 'multi-chip',
                showActualSize: false,
                showPixelScaleText: false,
                snapPixelPowers: false,
            };
        }
    }

    public hasPhysicalScale(): boolean {
        return this.nodes.some(node => !!node.chipScale.isPhysical);
    }

    public getPixelToWorldScale(): number | null {
        return this.pixelToWorldScale;
    }

    public getActualSizeScale(): number | null {
        return this.pixelToWorldScale && this.pixelToWorldScale > 0
            ? 1 / this.pixelToWorldScale
            : null;
    }

    public formatScaleLabel(currentWorldScale: number): string | null {
        if (!this.capabilities.showPixelScaleText || !this.pixelToWorldScale) return null;
        const pixelScale = currentWorldScale * this.pixelToWorldScale;
        if (!Number.isFinite(pixelScale) || !(pixelScale > 0)) return null;
        const exponent = Math.log2(pixelScale);
        const nearest = Math.round(exponent);
        if (Math.abs(exponent - nearest) < 1e-6) {
            if (nearest >= 0) return `${Math.pow(2, nearest)}:1`;
            return `1:${Math.pow(2, -nearest)}`;
        }
        return `${Math.round(pixelScale * 100)}%`;
    }

    public getSteppedScale(
        currentWorldScale: number,
        signedSteps: number,
        zoomStep: number = Math.SQRT2,
        snapDeadZone: number = 1e-6,
    ): number {
        if (!Number.isFinite(currentWorldScale) || !(currentWorldScale > 0) || !signedSteps) {
            return currentWorldScale;
        }
        const factor = this.pixelToWorldScale ?? 1;
        const spaceScale = currentWorldScale * factor;
        const exp = Math.log(spaceScale) / Math.log(zoomStep);
        const count = Math.max(1, Math.round(Math.abs(signedSteps)));

        let targetExp: number;
        if (signedSteps > 0) {
            const ceilExp = Math.ceil(exp);
            targetExp = (ceilExp - exp <= snapDeadZone ? ceilExp + 1 : ceilExp) + (count - 1);
        } else {
            const floorExp = Math.floor(exp);
            targetExp = (exp - floorExp <= snapDeadZone ? floorExp - 1 : floorExp) - (count - 1);
        }

        const nextSpaceScale = Math.pow(zoomStep, targetExp);
        return this.pixelToWorldScale ? nextSpaceScale / this.pixelToWorldScale : nextSpaceScale;
    }

    public getNextButtonScale(
        currentWorldScale: number,
        zoomIn: boolean,
        zoomStep: number = Math.SQRT2,
    ): number {
        return this.getSteppedScale(currentWorldScale, zoomIn ? 1 : -1, zoomStep, 1e-6);
    }

    public getWheelTargetScale(
        currentWorldScale: number,
        event: WheelScaleEvent,
        zoomStep: number = Math.SQRT2,
    ): number {
        if (!Number.isFinite(currentWorldScale) || !(currentWorldScale > 0) || !event || event.deltaY === 0) {
            return currentWorldScale;
        }
        if (isDiscreteWheelEvent(event)) {
            const notches = event.deltaMode === 1
                ? Math.max(1, Math.round(Math.abs(event.deltaY) / 3))
                : Math.max(1, Math.round(Math.abs(event.deltaY) / 100));
            const steps = event.deltaY < 0 ? notches : -notches;
            // Keep arbitrary multi-chip camera scales reversible across opposite wheel ticks.
            if (!this.capabilities.snapPixelPowers) return currentWorldScale * Math.pow(zoomStep, steps);
            return this.getSteppedScale(currentWorldScale, steps, zoomStep, 0.2);
        }
        return currentWorldScale * Math.pow(zoomStep, -event.deltaY / 100);
    }
}

export function createScaleHelper(nodes: readonly ScaleHelperNodeInfo[]): SceneScaleHelper {
    return new SceneScaleHelper(nodes);
}
