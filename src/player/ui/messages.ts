import type { ContentKind, PlayerError } from '../core/types';
import { isWebOS } from '../../lib/platform';

// Error texts (spec A.6, B.7, C.5). Never include URLs or account details.

export function errorText(e: PlayerError, kind: ContentKind, url?: string): string {
  const fileExt = url ? (/\.(\w{2,4})(\?|$)/.exec(url) || [])[1] : undefined;
  switch (e.kind) {
    case 'offline':
      return 'İnternet bağlantısı yok. Bağlantı gelince yayın sürecek.';
    case 'auth':
      return 'Sağlayıcı bu yayına izin vermedi. Abonelik veya bağlantı sınırını kontrol et.';
    case 'notfound':
      return kind === 'catchup'
        ? 'Bu programın kaydı sağlayıcıda bulunamadı.'
        : kind === 'live'
          ? 'Bu kanal sağlayıcıda bulunamadı.'
          : 'Bu video sağlayıcıda bulunamadı.';
    case 'unsupported':
      if (kind === 'catchup' && !isWebOS) return 'Bu arşiv bu cihazda açılamıyor, TV uygulamasında dene.';
      if (kind === 'live') return 'Bu yayın biçimi bu cihazda oynatılamıyor.';
      return fileExt && /mkv|avi|ts/i.test(fileExt) && !isWebOS
        ? `Bu dosya biçimi (${fileExt.toUpperCase()}) bu cihazda oynatılamıyor. TV uygulamasında açılır.`
        : 'Bu dosya biçimi bu cihazda oynatılamıyor.';
    case 'timeout':
      return 'Yayın yanıt vermiyor.';
    case 'decode':
      return kind === 'live' ? 'Yayın görüntüsü çözülemedi.' : 'Video çözülemedi.';
    default:
      return kind === 'live' ? 'Bu kanala şu an bağlanılamıyor.' : 'Video yüklenemedi.';
  }
}

/** Formats this device cannot play at all (warned before trying, spec B.7). */
export function knownUnsupported(url: string): boolean {
  if (isWebOS) return false;
  return /\.(mkv|avi)(\?|$)/i.test(url);
}
