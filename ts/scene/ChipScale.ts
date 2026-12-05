export const DEFAULT_FALLBACK_MM_PER_PIXEL = 0.01;

export interface ChipScaleInput {
    readonly width: number;
    readonly height: number;
    readonly widthMillimeter?: number;
    readonly heightMillimeter?: number;
}

export interface ChipScale {
    readonly mmPerPixel: number;
    readonly widthMm: number;
    readonly heightMm: number;
    readonly isPhysical: boolean;
}

export function computeChipScale(chip: ChipScaleInput): ChipScale {
    const pxW = chip.width > 0 ? chip.width : 1;
    const pxH = chip.height > 0 ? chip.height : 1;
    const hasPhysical = chip.widthMillimeter > 0 && chip.heightMillimeter > 0;
    const mmPerPixel = hasPhysical
        ? Math.sqrt((chip.widthMillimeter * chip.heightMillimeter) / (pxW * pxH))
        : DEFAULT_FALLBACK_MM_PER_PIXEL;
    return {
        mmPerPixel,
        widthMm: pxW * mmPerPixel,
        heightMm: pxH * mmPerPixel,
        isPhysical: hasPhysical,
    };
}
