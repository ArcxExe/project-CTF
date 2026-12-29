export interface ArchVmManifest {
  imageVersion: string;
  builtAt: string;
  diskSizeBytes: number;
  memorySizeMb: number;
  kernelUrl: string;
  initrdUrl: string;
  diskUrl: string;
  cmdline: string;
  biosUrl?: string;
  vgaBiosUrl?: string;
}

export interface ArchSnapshotMeta {
  userId: string;
  imageVersion: string;
  savedAt: string;
  compressed: boolean;
  byteLength: number;
}

export type ArchSnapshotRecord = ArchSnapshotMeta & {
  payload: ArrayBuffer;
};

export interface ArchStateFileMeta {
  version: 1;
  imageVersion: string;
  savedAt: string;
  compressed: boolean;
}
