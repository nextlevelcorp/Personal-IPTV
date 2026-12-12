# LG webOS TV Setup — Model Unknown

Bu yönerge model/webOS sürümü öğrenilince kesinleştirilecek. Menü isimleri ve Developer Mode uygunluğu sürüme göre değişebilir.

## Önce TV'den öğrenilecek bilgiler
- Tam model kodu (Ayarlar > Destek / TV bilgileri benzeri menü).
- webOS sürümü ve yazılım sürümü.
- TV'nin desteklediği codec/container/protokol bilgileri.
- TV'nin developer mode desteği ve ağ bağlantısı.

## Geliştirme ortamı
1. LG webOS TV SDK/CLI için LG resmi geliştirici dokümantasyonunu takip et.
2. TV'de Developer Mode uygulamasını ve geliştirici hesabı gereksinimlerini resmi yönergeye göre kontrol et.
3. Bilgisayar ve TV aynı yerel ağda olmalı.
4. Cihazı CLI/IDE üzerinden eşleştir; private key veya pairing bilgilerini repository'ye koyma.
5. Uygulamayı `.ipk` olarak paketle ve resmi yükleme adımlarını uygula.
6. Geliştirme modu/oturum süresi ve yeniden yükleme ihtiyacını LG yönergesinden kontrol et.

## TV UX testleri
- D-pad: yukarı/aşağı/sol/sağ/OK/back.
- Focus görünürlüğü ve focus sırası.
- Player overlay timeout ve tekrar görünür kılma.
- Kanal değiştirme süresi ve stream hata davranışı.
- Uzun kanal listesinde performans.
- TV uyku/uyanma ve uygulama lifecycle.
- Altyazı/audio track ve seek yalnızca stream destekliyorsa.

## Güvenlik
- Kamera/mikrofon API çağrısı veya izin tanımı olmamalı.
- TV'de gerçek credential içeren debug log veya ekran görüntüsü paylaşılmamalı.
- Sadece resmi SDK/CLI ve kendi sağlayıcı aboneliği kullanılmalı.
