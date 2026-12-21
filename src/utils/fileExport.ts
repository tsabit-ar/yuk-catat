import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve(base64);
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/**
 * Menyimpan file Blob baik di browser web (unduhan standar)
 * maupun di Android/iOS native (Capacitor Filesystem + Share sheet).
 */
export async function saveOrShareFile(
  blob: Blob,
  filename: string,
  dialogTitle = 'Simpan atau Bagikan File'
): Promise<{ mode: 'native' | 'web'; path?: string }> {
  if (!Capacitor.isNativePlatform()) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    return { mode: 'web' };
  }

  const base64Data = await blobToBase64(blob);
  const filePath = `YukCatat/${filename}`;

  let savedUri: string;
  let savedPath = filePath;

  try {
    const writeResult = await Filesystem.writeFile({
      path: filePath,
      data: base64Data,
      directory: Directory.Documents,
      recursive: true,
    });
    savedUri = writeResult.uri;
    savedPath = `Documents/${filePath}`;
  } catch {
    // Fallback ke Cache jika Documents dibatasi oleh kebijakan scoped storage perangkat
    const cacheResult = await Filesystem.writeFile({
      path: filename,
      data: base64Data,
      directory: Directory.Cache,
      recursive: true,
    });
    savedUri = cacheResult.uri;
    savedPath = `Cache/${filename}`;
  }

  try {
    await Share.share({
      title: filename,
      text: `File dari YukCatat: ${filename}`,
      url: savedUri,
      dialogTitle,
    });
  } catch (err) {
    // User mungkin menutup dialog share — file tetap sudah tersimpan
    console.info('[FileExport] Dialog share ditutup atau tidak tersedia:', err);
  }

  return { mode: 'native', path: savedPath };
}
