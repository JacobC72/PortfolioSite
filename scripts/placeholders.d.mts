export declare const TOKEN: string;
export declare function findInText(source: string): { line: number; text: string }[];
export declare function scan(roots: string[], cwd?: string): { file: string; line: number; text: string }[];
