import { DrawablePolylinePack } from '../editable/DrawablePolyline';
import { DrawableTextPack } from '../editable/DrawableText';
import { ANNOTATION_DATA_VERSION } from './AnnotationVersion';

export { ANNOTATION_DATA_VERSION };

export class Annotation {
    aid: number; //key
    title: string;

    //relation
    chipName: string;
    userId: number; //GitHub userId
    userName: string; //GitHub userName (display only)

    createTime: number;
    updateTime: number;

    //listchip may include the full content inline; selection then needs no extra request
    version?: number;
    content?: AnnotationContentPayload;
}

export class AnnotationContent {
    aid: number;
    version: number; //Server-side content format version.

    content: AnnotationContentPayload;
}

export type AnnotationContentPayload = AnnotationData | Record<string, unknown>;

export class AnnotationData {
    version: number = ANNOTATION_DATA_VERSION;
    w?: number;
    h?: number;
    polylines: DrawablePolylinePack[];
    texts: DrawableTextPack[];

    static dummy(): AnnotationData {
        let r = new AnnotationData();
        r.polylines = [];
        r.texts = [];
        return r;
    }
}
