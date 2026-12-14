export function isPublic(path: string): boolean;
export function findPrivateTraces(files: { path: string; text: string }[], secrets: string[]): string[];
export function findPdfTraces(path: string, bytes: Uint8Array, secrets: string[]): string[];
