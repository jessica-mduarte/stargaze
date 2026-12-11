/** A problem the reader found and kept going: shown in the dashboard next to the affected item. */
export interface ReaderWarning {
  /** Path relative to the project root, with forward slashes (for example `openspec/config.yaml`). */
  path: string;
  message: string;
}
