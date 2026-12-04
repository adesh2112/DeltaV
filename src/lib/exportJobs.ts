import { ChildProcess } from "child_process";

const globalForExports = globalThis as unknown as {
  activeExportProcesses?: Map<string, ChildProcess>;
};

export function registerExportProcess(jobId: string, proc: ChildProcess) {
  if (!globalForExports.activeExportProcesses) {
    globalForExports.activeExportProcesses = new Map();
  }
  globalForExports.activeExportProcesses.set(jobId, proc);
}

export function unregisterExportProcess(jobId: string) {
  globalForExports.activeExportProcesses?.delete(jobId);
}

export function cancelExportProcess(jobId: string): boolean {
  const proc = globalForExports.activeExportProcesses?.get(jobId);
  if (!proc) return false;
  proc.kill("SIGKILL");
  globalForExports.activeExportProcesses?.delete(jobId);
  return true;
}
