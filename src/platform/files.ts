/**
 * Moving save files in and out of the app.
 * Android: export writes to the shared Documents folder (ARCANA/…), where file
 * managers and cloud apps can reach it. Web: a normal download.
 * Import uses a file picker on both (an <input type="file">, handled by the UI).
 */
import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';

function toBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** Returns where the file went (a path on Android, the file name on the web). */
export async function exportFile(name: string, bytes: Uint8Array): Promise<string> {
  if (Capacitor.isNativePlatform()) {
    const path = `ARCANA/${name}`;
    await Filesystem.writeFile({ path, data: toBase64(bytes), directory: Directory.Documents, recursive: true });
    return `Documents/${path}`;
  }
  const url = URL.createObjectURL(new Blob([bytes.slice().buffer], { type: 'application/octet-stream' }));
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return name;
}
