import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

/** iOS / Android app: save a file to the app's cache folder and offer it on the share sheet. */
export async function shareFile(name: string, blob: Blob): Promise<void> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  const { uri } = await Filesystem.writeFile({ path: name, data: btoa(bin), directory: Directory.Cache });
  try {
    await Share.share({ title: name, files: [uri] });
  } catch (e) {
    // Closing the share sheet without picking anything is not an error.
    if (!/cancel/i.test((e as Error).message ?? '')) throw e;
  }
}
