# Personal TV'yi LG televizyona kurma

Bu rehber, hiç kod bilgisi olmadan uygulamayı LG webOS televizyonuna kurman için yazıldı.
İlk kurulum yaklaşık 30–45 dakika sürer. Sonraki güncellemeler 2–3 dakika.

Hazırlaman gerekenler:

- LG televizyon ve kumandası
- Televizyonla **aynı Wi‑Fi / ağa** bağlı bir bilgisayar (Windows veya Mac)
- Bir e‑posta adresi (LG geliştirici hesabı için, ücretsiz)

> Senin televizyonun **LG SM8000PLA** (2019, webOS 4.5). Uygulama bu modelin eski tarayıcı
> motoruna (Chromium 53) göre ayrıca derleniyor; Actions'tan indirdiğin `.ipk` buna uygun.

> Neden bu kadar adım var? LG, mağazada olmayan uygulamaları sadece "Geliştirici Modu" açık
> televizyonlara izin veriyor. Bu tamamen LG'nin resmi ve ücretsiz yolu; televizyona zarar vermez,
> garantiyi etkilemez.

---

## Adım 1: LG geliştirici hesabı aç (bilgisayarda, 5 dk)

1. Tarayıcıda **https://webostv.developer.lge.com** adresine git.
2. Sağ üstte **Sign In** > **Create Account** ile hesap aç ve e‑postanı doğrula.
3. Kullanıcı adını (e‑posta) ve şifreni bir kenara yaz, televizyonda lazım olacak.

## Adım 2: Televizyonda Geliştirici Modu'nu aç (televizyonda, 10 dk)

1. Televizyonda **LG Content Store** (bazı modellerde **Apps**) uygulamasını aç.
2. Arama kısmına **Developer Mode** yaz ve LG'nin **Developer Mode** uygulamasını kur.
3. Uygulamayı aç ve 1. adımdaki LG geliştirici hesabınla giriş yap.
4. **Dev Mode Status** düğmesini **ON** yap. Televizyon yeniden başlar.
5. Developer Mode uygulamasını tekrar aç ve **Key Server** düğmesini **ON** yap.
6. Ekranda şunları göreceksin, bir kenara yaz:
   - **IP adresi** (örnek: `192.168.1.45`)
   - **Passphrase** (6 karakterlik kod, örnek: `A1B2C3`)
   - **Remain session** (kalan süre, örnek: `999:59:00` veya `49:59`)

> **Önemli:** Geliştirici Modu süresi dolunca kurduğun uygulama kapanır. Süre bitmeden
> Developer Mode uygulamasını açıp **Extend** düğmesine basarak süreyi uzatabilirsin.
> Haftada bir açıp Extend'e basmayı alışkanlık yap.

## Adım 3: Uygulama dosyasını indir (bilgisayarda, 2 dk)

Uygulamanın TV kurulum dosyası (`.ipk`) her güncellemede GitHub tarafından otomatik hazırlanıyor.

1. **https://github.com/nextlevelcorp/Personal-IPTV/actions/workflows/webos-package.yml** adresine git.
2. En üstteki yeşil tikli çalışmaya tıkla.
3. Sayfanın altındaki **Artifacts** bölümünden **personal-tv-ipk** dosyasını indir.
4. İnen zip dosyasını aç. İçinden `com.personaliptv.app_..._all.ipk` dosyası çıkacak.

## Adım 4: Kurulum programını yükle (bilgisayarda, 5 dk)

En kolay yol, komut yazmadan çalışan **webOS Dev Manager** programı.

1. **https://github.com/webosbrew/dev-manager-desktop/releases** adresine git.
2. En üstteki sürümün **Assets** bölümünden bilgisayarına uygun dosyayı indir:
   - Windows: `.msi` ile biten dosya
   - Mac: `.dmg` ile biten dosya
3. Normal bir program gibi kur ve aç.

## Adım 5: Televizyonu programa tanıt (5 dk)

1. webOS Dev Manager'da **Add Device** (Cihaz ekle) düğmesine bas.
2. Televizyonun ekranda göründüyse seç. Görünmediyse IP adresini elle yaz
   (2. adımda not ettiğin adres).
3. **Passphrase** sorulunca 2. adımda not ettiğin 6 karakterlik kodu yaz.
4. Bağlantı kurulunca televizyon listede yeşil görünür.

## Adım 6: Uygulamayı kur (2 dk)

1. webOS Dev Manager'da **Apps** sekmesine geç.
2. **Install** (veya **+**) düğmesine bas ve 3. adımda çıkardığın `.ipk` dosyasını seç.
3. Kurulum bitince televizyonun uygulama listesinde **Personal TV** görünür.
4. Uygulamayı aç, sağlayıcının verdiği **sunucu adresi, kullanıcı adı ve şifre** ile giriş yap.

Girişte **Bu cihazda hatırla** kutusunu işaretlersen TV bir dahaki açılışta seni tekrar
sormaz. İşaretlemezsen bilgiler kaydedilmez. Ayarlar'daki **Çıkış yap** hepsini siler.

Uygulama **Ana Sayfa** ile açılır: yarım kalan film ve bölümler, favori ve son izlenen
kanallar, favori filmler/diziler ve yeni eklenen filmler burada. Üstteki menüden (Yukarı tuşu)
**Canlı TV, Filmler, Diziler, Ara** ve **Ayarlar**'a geçersin. Herhangi bir bölümde **Geri**
tuşu Ana Sayfa'ya döner. Kanal listesinde veya film/dizi listesinde **Kırmızı** tuş seçili
öğeyi favorilere ekler ya da çıkarır.

Ayarlar'da oynatma tercihleri (otomatik sonraki bölüm, sarma aralığı, açılış ekranı),
**ebeveyn kilidi** (+18 kategorileri 4 haneli PIN ile kilitler) ve geçmişi/favorileri
temizleme bulunur. Hesap bilgileri maskeli gösterilir; istersen 10 saniyeliğine açılır.

Canlı TV izlerken:

| Tuş | Ne yapar |
| --- | --- |
| Yukarı / Aşağı, CH + / CH − | Önceki / sonraki kanal |
| Rakam tuşları | Kanal numarasına gider (ör. 1, 2 → 12. kanal) |
| 0 | Bir önceki izlediğin kanala döner |
| Sol / Sağ veya Yeşil | Yayın akışı (mini EPG). Arşivi olan geçmiş programlar "↺ Arşiv" işaretlidir, OK ile izlenir |
| OK | Kontrolleri açar |
| Kırmızı | Kanalı favorilere ekler / çıkarır |
| Sarı | Teknik bilgi (çözünürlük, bit hızı, codec, tampon) |
| Mavi | Ayarlar: altyazı, ses dili, uyku zamanlayıcısı |
| Geri | Önce kontrolleri gizler, sonra kanal listesine döner |

Film, dizi ve arşiv izlerken:

| Tuş | Ne yapar |
| --- | --- |
| Sağ / Sol | İleri / geri sarar. Art arda basınca hızlanır: 10 sn → 30 sn → 60 sn |
| ⏩ / ⏪ | 30 saniye ileri / geri |
| OK veya ▶︎⏸ | Oynat / duraklat |
| Yukarı / Aşağı | Kontrolleri açar: hız, altyazı, ses dili, sonraki bölüm |
| Yeşil | Altyazı |
| Sarı / Mavi | Teknik bilgi / ayarlar |
| CH + / CH − (arşivde) | Önceki / sonraki program |
| Kırmızı (arşivde) | Canlı yayına geçer |
| Geri | Kontrolleri gizler, sonra çıkar. Kaldığın yer otomatik kaydedilir |

Desteklenmeyen bir şey varsa (örneğin yayında altyazı yoksa) o düğme hiç görünmez.

---

## Güncelleme nasıl yapılır?

Yeni bir sürüm hazırladığımda sana haber vereceğim. Yapman gereken:

1. 3. adımı tekrarla (yeni `.ipk` dosyasını indir).
2. webOS Dev Manager'da 6. adımı tekrarla.

Not: LG, uygulama güncellenince uygulamanın kayıtlı bilgilerini silebiliyor. Güncellemeden sonra
giriş bilgilerini tekrar girmen gerekebilir.

## Sorun giderme

| Sorun | Çözüm |
| --- | --- |
| Uygulama listede yok / açılmıyor | Developer Mode uygulamasında süre bitmiş olabilir. Uygulamayı aç, **Extend**'e bas, gerekirse 6. adımı tekrarla. |
| Dev Manager televizyona bağlanamıyor | Televizyon ve bilgisayar aynı ağda mı? Developer Mode uygulamasında **Key Server ON** mu? Passphrase değişmiş olabilir, yenisini gir. |
| "Kullanıcı adı veya şifre hatalı" | Bilgileri sağlayıcının mesajından kopyalayarak tekrar dene. Sunucu adresinde `http://` ve port (örn. `:8080`) olmalı. |
| Kanal açılmıyor | Kanal o an yayında olmayabilir; yukarı/aşağı ile başka kanala geç. Hepsi açılmıyorsa aboneliğinin aktif olduğunu kontrol et. |

## Komut satırıyla kurulum (isteğe bağlı, ileri seviye)

Bilgisayarında Node.js varsa:

```bash
npm install -g @webos-tools/cli
ares-setup-device --add tv --info "{'host':'TV_IP_ADRESI','port':'9922','username':'prisoner'}"
ares-novacom --device tv --getkey     # passphrase sorulur
ares-install --device tv com.personaliptv.app_0.1.0_all.ipk
ares-launch --device tv com.personaliptv.app
```

## Güvenlik notları

- Uygulama mikrofon, kamera veya televizyonun başka hiçbir özelliğine erişmez.
- Reklam, analiz veya takip kodu yoktur. Uygulama sadece senin girdiğin IPTV sunucusuyla konuşur.
- Giriş bilgilerin yalnızca televizyonun kendisinde saklanır, hiçbir yere gönderilmez.
- Televizyondaki yardımcı servis sadece televizyonun kendi içinden (127.0.0.1) erişilebilir,
  ev ağındaki başka cihazlar ona ulaşamaz.
