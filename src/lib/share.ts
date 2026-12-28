import { Platform, Share } from 'react-native';

/**
 * Hands a file's contents to the person.
 *
 * On the web that is a download. On a phone it is the share sheet, which is
 * how an operator actually moves a file here — into WhatsApp, to the
 * accountant. Expo Go has no file-system write we could rely on without a
 * native module, and the share sheet needs none.
 */
export async function shareText(filename: string, text: string, mime = 'text/csv;charset=utf-8'): Promise<void> {
  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    const url = URL.createObjectURL(new Blob([text], { type: mime }));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return;
  }
  await Share.share({ title: filename, message: text });
}

/** A plain message — a ticket summary — through the share sheet. */
export async function shareMessage(message: string, title?: string): Promise<void> {
  if (Platform.OS === 'web' && typeof navigator !== 'undefined') {
    const nav = navigator as Navigator & { share?: (data: ShareData) => Promise<void> };
    if (nav.share) {
      await nav.share({ title, text: message });
      return;
    }
    await navigator.clipboard?.writeText(message);
    return;
  }
  await Share.share({ title, message });
}
