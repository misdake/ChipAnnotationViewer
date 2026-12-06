import { NetUtil } from '../util/NetUtil';
import { ANNOTATION_DATA_VERSION, Annotation, AnnotationContent, AnnotationData } from './Annotation';
import { Comment } from './Comment';

declare const __API_SERVER__: string;

const API_SERVER = __API_SERVER__;

type UserInfo = { userName: string, userId: number };

export type RecentUpdateEvent = {
    kind: 'chip' | 'annotation-create' | 'annotation-update' | 'comment';
    time: number;
    chip: string;
    chips?: string[];
    chipDisplay?: string;
    aid?: number;
    title?: string;
    userName?: string;
};

function getToken() {
    let token = localStorage.getItem('chipannotation-token');
    return token && token !== 'undefined' ? token : null;
}

const openedWindows : Window[] = [];

export class ClientApi {
    private static get<T>(url: string): Promise<T> {
        return new Promise((resolve, reject) => {
            NetUtil.get(url, json => {
                try {
                    let array = JSON.parse(json) as T;
                    resolve(array);
                } catch (e) {
                    reject(e);
                }
            }, getToken(), true, reject);
        });
    }
    private static post<B, T>(url: string, body: B): Promise<T> {
        return new Promise((resolve, reject) => {
            NetUtil.post(url, body, json => {
                try {
                    let result = JSON.parse(json) as T;
                    resolve(result);
                } catch (e) {
                    reject(e);
                }
            }, getToken(), true, reject);
        });
    }

    static openLoginTab() {
        let newWindow = window.open(`${API_SERVER}/login/github`, '_blank');
        openedWindows.push(newWindow);
        newWindow.focus();
    }
    static closeAllLoginTabs() {
        for (let w of openedWindows) {
            w.close();
        }
        openedWindows.length = 0;
    }

    static storeLoginToken(event: MessageEvent): boolean {
        if (event.origin !== new URL(API_SERVER).origin) return false;
        const token = event.data ? event.data.token : undefined;
        if (typeof token !== 'string' || token.length === 0) return false;
        localStorage.setItem('chipannotation-token', token);
        return true;
    }

    static getCurrentLogin(): Promise<UserInfo> {
        return ClientApi.get(`${API_SERVER}/login/get`);
    }
    static logout(): Promise<boolean> {
        return new Promise(resolve => {
            localStorage.removeItem('chipannotation-token');
            let done = false;
            let finish = () => {
                if (done) return;
                done = true;
                resolve(true);
            };
            NetUtil.get(`${API_SERVER}/login/logout`, _ => finish(), null, true);
            setTimeout(() => finish(), 500);
        });
    }

    static listAnnotationByChip(chipName: string): Promise<Annotation[]> {
        return ClientApi.get(`${API_SERVER}/annotation/listchip/${encodeURIComponent(chipName)}`);
    }
    static listAnnotationByUserId(userId: number): Promise<Annotation[]> {
        return ClientApi.get(`${API_SERVER}/annotation/listuser/${userId}`);
    }
    static listAnnotationByUpdateTime(): Promise<Annotation[]> {
        return ClientApi.get(`${API_SERVER}/annotation/listrecent`);
    }

    static listRecentUpdates(): Promise<RecentUpdateEvent[]> {
        return ClientApi.get(`${API_SERVER}/rss/recent.json`);
    }

    static getAnnotationContent(aid: number): Promise<AnnotationContent> {
        return ClientApi.get(`${API_SERVER}/annotation/get/${aid}`);
    }
    static getAnnotationDetail(aid: number): Promise<Annotation> {
        return ClientApi.get(`${API_SERVER}/annotation/detail/${aid}`);
    }

    //resolve a legacy GitHub issue comment id (old url param) to the imported annotation
    static getAnnotationByCommentId(commentId: number): Promise<Annotation> {
        return ClientApi.get(`${API_SERVER}/annotation/bycomment/${commentId}`);
    }

    static createAnnotation(title: string, content: AnnotationData): Promise<Annotation> {
        return ClientApi.post(`${API_SERVER}/annotation/create`, {title, content, version: ANNOTATION_DATA_VERSION});
    }
    static updateAnnotation(aid: number, title: string, content: AnnotationData): Promise<Annotation> {
        return ClientApi.post(`${API_SERVER}/annotation/update/${aid}`, {title, content, version: ANNOTATION_DATA_VERSION});
    }
    static deleteAnnotation(aid: number): Promise<boolean> {
        return ClientApi.get(`${API_SERVER}/annotation/delete/${aid}`);
    }

    static getCommentCount(chipName: string, annotation: number): Promise<number> {
        if (annotation > 0) {
            return ClientApi.get(`${API_SERVER}/comment/annotation/count/${annotation}`);
        }
        return ClientApi.get(`${API_SERVER}/comment/count/${encodeURIComponent(chipName)}/0`);
    }
    static openCommentEvents(chipName: string, annotation: number): EventSource {
        if (annotation > 0) {
            return new EventSource(`${API_SERVER}/comment/annotation/events/${annotation}`, {withCredentials: true});
        }
        return new EventSource(`${API_SERVER}/comment/events/${encodeURIComponent(chipName)}/0`, {withCredentials: true});
    }
    static listComments(chipName: string, annotation: number): Promise<Comment[]> {
        if (annotation > 0) {
            return ClientApi.get(`${API_SERVER}/comment/annotation/list/${annotation}`);
        }
        return ClientApi.get(`${API_SERVER}/comment/list/${encodeURIComponent(chipName)}/0`);
    }
    static createComment(chipName: string, annotation: number, content: string): Promise<Comment> {
        if (annotation > 0) {
            return ClientApi.post(`${API_SERVER}/comment/annotation/create/${annotation}`, {content});
        }
        return ClientApi.post(`${API_SERVER}/comment/create/${encodeURIComponent(chipName)}/0`, {content});
    }
    static deleteComment(cid: number): Promise<boolean> {
        return ClientApi.post(`${API_SERVER}/comment/delete/${cid}`, {});
    }
}
