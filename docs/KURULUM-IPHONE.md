# iPhone'da gerçek hesapla kullanmak

GitHub Pages'teki site yalnızca demo içindir. Kendi IPTV hesabınla iPhone'da izlemek için
sana ait, ücretsiz bir **Cloudflare aktarıcısı** kurarsın. Bunu bir kere yaparsın; sonra
uygulama güncellemeleri kendiliğinden gelir.

## Neden gerekli, ne yapar?

- Sağlayıcının adresi `http://` ile başlıyor. iPhone Safari, `https` bir sayfanın içinden
  `http` bağlantıya izin vermez. Aktarıcı uygulamayı `https` ile sunar ve kanal/film
  listelerini sağlayıcından senin yerine ister.
- IPTV kullanıcı adın ve şifren **iPhone'a hiç gelmez**. Cloudflare'de, yalnızca senin
  hesabında şifreli "Secret" olarak durur. iPhone'da tek bildiğin şey kendi belirlediğin
  **erişim şifresi**dir.
- Aktarıcı yalnızca senin sağlayıcına bağlanır, erişim şifresi olmadan hiçbir şey yapmaz.
  Herkese açık bir aktarıcı (proxy) değildir.
- **Video Cloudflare'den geçmez.** Cloudflare'in ücretsiz planı video taşımaya izin vermez.
  Video sağlayıcının kendi `https` adresinden doğrudan gelir. Sağlayıcın `https` sunmuyorsa
  listeler çalışır ama video açılmaz (aşağıda "Video açılmıyorsa").

## 1. Cloudflare hesabı aç (5 dakika)

1. Bilgisayardan <https://dash.cloudflare.com/sign-up> adresine git, e-posta ve şifreyle
   ücretsiz hesap aç, e-postandaki onay bağlantısına tıkla.
2. Kredi kartı gerekmez. Alan adı (domain) eklemen gerekmez; "Add a domain" gibi
   ekranları atla.

## 2. Aktarıcıyı GitHub'dan kur

1. Cloudflare panelinde soldan **Workers & Pages**'e (bazı ekranlarda **Compute (Workers)**) gir.
2. **Create** düğmesine bas, **Import a repository** (Git deposunu içe aktar) seç.
3. **Connect GitHub** de ve GitHub hesabınla giriş yap. Cloudflare'in hangi depolara
   erişeceğini sorduğunda **Only select repositories** seçip yalnızca
   `nextlevelcorp/Personal-IPTV`'yi işaretle.
4. Depo listesinden **Personal-IPTV**'yi seç ve şu ayarları gir:

   | Alan | Değer |
   | --- | --- |
   | Project name (Worker adı) | `personal-tv` (tam olarak böyle yaz) |
   | Branch | `main` |
   | Build command | `npm ci && npm run build:gateway` |
   | Deploy command | `npx wrangler deploy --config relay/wrangler.jsonc` |
   | Root directory | boş bırak |

5. **Deploy** (veya **Save and Deploy**) de. İlk kurulum 2-4 dakika sürer. Bittiğinde
   sayfada `https://personal-tv.<senin-adın>.workers.dev` biçiminde bir adres görürsün.
   Bu adresi not al.

## 3. Gizli bilgileri gir

1. Aynı Worker'da **Settings** → **Variables and Secrets** bölümüne gir.
2. **Add** ile aşağıdaki dördünü tek tek ekle. Her birinde **Type** olarak mutlaka
   **Secret** seç (Text değil):

   | Variable name | Value |
   | --- | --- |
   | `XTREAM_SERVER` | Sağlayıcının gerçek adresi, `http://` ve port ile birlikte (ör. `http://ornek.com:8080`). TV'de kısa link (tinyurl vb.) kullanıyorsan onu değil, kısa linki açınca tarayıcıda görünen adresi yaz. |
   | `XTREAM_USER` | IPTV kullanıcı adın |
   | `XTREAM_PASS` | IPTV şifren |
   | `ACCESS_PASSWORD` | iPhone'da gireceğin yeni bir şifre. En az 12 karakter olsun, başka yerde kullanma. Örneğin dört rastgele kelime: `deniz-lamba-kirpi-yedi` |

3. **Deploy** (veya **Save**) de. Değerler kaydedildikten sonra Cloudflare'de bile tekrar
   görünmez; yalnızca değiştirilebilir.

## 4. iPhone'a ekle

1. iPhone'da **Safari** ile 2. adımdaki `https://personal-tv.….workers.dev` adresini aç.
2. Erişim şifreni (`ACCESS_PASSWORD`) gir.
3. Alttaki **Paylaş** düğmesine (yukarı ok olan kare) bas → **Ana Ekrana Ekle** → **Ekle**.
4. Artık uygulamayı ana ekrandaki **Personal TV** simgesinden aç. 30 gün boyunca şifre
   sormaz; **Ayarlar → Çıkış yap** ile hemen kapanır.

**Ayarlar → Hesap → Video** satırı, videonun iPhone'da açılıp açılamayacağını gösterir.

## Video açılmıyorsa

Ayarlar'daki Video satırında şunlardan biri yazıyorsa:

- **"Sağlayıcın video için https sunmuyor"**: Sağlayıcına "Xtream hesabım için https
  adresi ve portu var mı?" diye sor. Bir `https://…` adresi verirlerse Cloudflare'de
  5. bir Secret ekle: `XTREAM_HTTPS` = o adres (ör. `https://ornek.com:8443`), sonra Deploy.
- **"Sağlayıcının https adresine ulaşılamadı"**: Sağlayıcının https adresi var ama
  iPhone'un kabul ettiği geçerli bir sertifikası yok. Yine sağlayıcına sor ya da
  `XTREAM_HTTPS` ile doğru adresi gir.

İkisi de olmuyorsa video için sana ait küçük bir sunucu gerekir (aylık ~5 €). Bu durumda
haber ver, o kurulumu ayrıca hazırlarım. TV uygulaması bundan etkilenmez, orada her şey çalışır.

## iPhone'un sınırları

- iPhone Safari **MKV** ve **AVI** dosyalarını oynatamaz. Sağlayıcıdaki bir film ya da dizi
  bölümü bu biçimdeyse iPhone'da "Bu dosya biçimi (MKV) bu cihazda oynatılamıyor" uyarısı çıkar; aynı içerik TV'de
  açılır. Canlı kanallar ve MP4 filmler iPhone'da da açılır.
- Sağlayıcı tek bağlantıya izin veriyorsa TV'de izlerken iPhone'da aynı anda izleyemezsin.

## Güvenlik notları

- Erişim şifreni değiştirmek için `ACCESS_PASSWORD` Secret'ını güncelle. Bütün cihazlardaki
  oturumlar hemen kapanır. Telefonunu kaybedersen bunu yap.
- Cloudflare panelindeki **Logs / Observability** kapalı bırakıldı; istek kayıtları tutulmaz.
- Uygulama güncellemeleri `main` dalına her birleştirmede kendiliğinden kurulur.
- Aktarıcıyı kaldırmak için Cloudflare'de Worker'ı sil (Settings → Delete).
