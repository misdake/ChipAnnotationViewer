export class Comment {
    cid: number;
    chipName?: string;
    annotation: number;

    userId: number;
    userName: string;

    content: string;
    format: 'plain';
    createTime: number;
}
