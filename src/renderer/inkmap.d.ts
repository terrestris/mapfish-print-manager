/** Internal API of the generated, patched Inkmap bundle (not the upstream package). */
export interface PrintSpec {
  layers: Record<string, unknown>[];
  size: [number, number, 'px'];
  center: number[];
  projection: string;
  scale: number;
  dpi: number;
  attributions: false;
  northArrow: false;
  scaleBar: false;
}

export interface PrintStatus {
  status: 'pending' | 'ongoing' | 'finished' | 'canceled';
  errors?: unknown[];
  imageBlob?: Blob | null;
}

export function queuePrint(spec: PrintSpec): Promise<number>;
export function getJobStatus(id: number): import('rxjs').Observable<PrintStatus>;
export function cancelJob(id: number): void;
