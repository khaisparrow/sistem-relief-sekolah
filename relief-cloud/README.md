# Relief Sekolah — versi Cloud 2.4.1

Sistem guru ganti menggunakan **React + TypeScript**, **Cloudflare Workers** dan **Neon PostgreSQL**. Kod disimpan di GitHub. Versi Google Apps Script / Google Sheets dalam projek asal terus boleh digunakan secara berasingan.

## Apa yang boleh dibuat

- Pilih dan simpan guru tidak hadir seorang pada satu masa; sebab dalam menu pilihan serta catatan bebas, sepanjang atau sebahagian hari.
- Cadangkan guru yang tersedia berdasarkan masa sebenar, ketidakhadiran, pengajaran dan relief sedia ada. Agihan mengutamakan bilangan relief harian, kemudian beban pengajaran asal. Cadangan perlu disemak sebelum disimpan.
- Simpan penetapan secara berkumpulan atau pilih/tukar seorang guru secara manual.
- Tab Relief Harian, Ringkasan Guru, Senarai Guru Tidak Hadir serta cetakan A4 melintang.
- Reset penetapan untuk satu tarikh: rekod relief ditandakan **BATAL**, rekod ketidakhadiran kekal.
- Import jadual baharu melalui CSV / Excel / JSON; pratonton, padanan identiti guru dan tarikh kuat kuasa. Versi terdahulu disimpan untuk rujukan tarikh lama.
- Menu **Pengurusan AJK** untuk pentadbir menambah / membuang e-mel tanpa membuka Cloudflare.
- Lencana SMK Taman Desa 2 pada halaman log masuk, navigasi dan cetakan.
- Beberapa AJK boleh bekerja pada tarikh sama. Rekod guru berlainan digabungkan. Pertindihan sebenar ditolak oleh pelayan dan transaksi pangkalan data.

## Untuk cikgu: penggunaan pertama

1. Buka pautan aplikasi yang diberikan oleh pentadbir.
2. Masukkan e-mel yang dibenarkan dan tekan **Hantar kod**. Semak peti masuk / spam, kemudian masukkan kod enam digit. Tidak perlu langganan ChatGPT untuk menggunakan aplikasi ini.
3. Pentadbir buka **Import jadual**, pilih fail eksport JadualPDF dan tetapkan nama edisi serta tarikh kuat kuasa.
4. Semak jumlah guru, padanan nama dan perubahan penetapan, kemudian sahkan import.
5. Pada **Relief harian**, pilih tarikh dan seorang guru tidak hadir, isi sebab serta tempoh, kemudian tekan **Simpan ketidakhadiran**. Ulang untuk guru seterusnya.
6. Tekan **Cadangkan guru ganti**, semak calon dan catatan, tandakan pengesahan, kemudian simpan penetapan.

Semak tarikh kuat kuasa jika senarai guru kelihatan seperti jadual lama. Jadual bagi tarikh terdahulu memang menggunakan edisi yang berkuat kuasa pada tarikh itu. Aplikasi menyediakan butang untuk membuka edisi terkini.

Perubahan pengguna lain disemak setiap 15 saat ketika tab aktif. Ini penyelarasan berkala, bukan kemas kini serta-merta. Menekan **Muat semula** juga mendapatkan data terkini. Pelayan sentiasa menyemak data paling baharu ketika menyimpan.

## Fail jadual dan format PDF

Versi ini menerima **fail jadual yang telah diekstrak**, bukan PDF secara langsung. Gunakan aplikasi Python JadualPDF dalam projek asal untuk menukar PDF kepada CSV / Excel / JSON, dan selesaikan ralat semakan sebelum import.

**PDF sekolah lain tidak semestinya serasi.** Ketepatan bergantung pada susun atur, petak, hari, waktu serta teks dalam PDF. PDF imbasan / gambar atau format jadual yang berbeza boleh memerlukan OCR atau pelarasan pengekstrak. Bilangan guru dan bilangan waktu boleh berbeza, tetapi struktur eksport mesti sah. Semak hasil dengan PDF asal; jangan anggap semua PDF boleh ditukar tanpa semakan.

CSV mesti mempunyai lajur berikut:

```csv
guru_id,nama_guru,hari_no,waktu,masa_mula,masa_tamat,subjek_label,kelas_label
G001,CIKGU CONTOH,1,1,07:30,08:00,ASK,2 AMANAH
```

`hari_no`: 1=Isnin hingga 5=Jumaat dalam versi ini. `waktu`: 1 hingga 30. Masa: `HH:mm` dalam format 24 jam. Satu baris bagi satu guru, hari dan waktu; kelas gabungan kekal dalam label kelas, bukan baris bertindih. Nombor waktu yang sama mesti mempunyai masa yang konsisten sepanjang minggu. Jadual Ahad atau masa waktu yang berbeza mengikut hari memerlukan pelarasan sebelum digunakan. Excel memerlukan tab `Jadual` dan, jika nama tidak ada pada setiap baris, tab `Guru`. JSON menggunakan senarai `jadual` dan `guru` daripada JadualPDF. Had muat naik ialah 5 MB, 500 guru dan 20,000 waktu.

Semasa jadual baharu diimport, guru yang tiada dalam edisi baharu dikeluarkan daripada senarai aktif, sementara sejarah dikekalkan. Padankan nama yang bertukar dengan identiti lama jika orang yang sama. Pilih **Guru baharu** hanya jika benar-benar orang lain. Penetapan akan datang yang terjejas dibentangkan dalam pratonton sebelum ditandakan BATAL. Import jadual bukan pemindahan automatik sejarah Google Sheets.

## Menjalankan versi contoh di komputer

Pasang [Node.js LTS](https://nodejs.org/) versi 22.12 atau lebih baharu. Buka Terminal dalam folder `relief-cloud`, kemudian:

```powershell
npm ci
npm run dev
```

Buka `http://127.0.0.1:5173`. Contoh menggunakan PostgreSQL setempat melalui PGlite dengan guru rekaan. Pilih akaun contoh pentadbir, AJK 1 atau AJK 2 di penjuru atas. Data contoh disimpan dalam `.local/postgres`; ia berasingan daripada Neon. Pelayan setempat hanya mendengar pada alamat loopback. Selepas kod Worker diubah, hentikan dan jalankan semula `npm run dev`.

Jangan dedahkan mod setempat ke internet. Pilihan akaun contoh hanya tersedia dalam pembangunan dan tidak memberikan akses kepada aplikasi sebenar.

## Menyediakan akaun cloud untuk sekolah sendiri

### 1. Neon

1. Cipta projek Neon PostgreSQL, sebaiknya berhampiran Malaysia, contohnya Singapore.
2. Cipta pangkalan data `relief`. Salin connection string untuk pelayan.
3. Jalankan semua fail SQL dalam folder `migrations/` mengikut urutan nama (`001` hingga `006`) melalui SQL Editor Neon. Alternatif: tetapkan `DATABASE_URL` pada persekitaran Terminal dan jalankan `npm run db:migrate`.
4. Aktifkan Neon Auth pada pangkalan data sama. Aktifkan Email OTP / e-mel dengan kod, benarkan pendaftaran serta wajibkan pengesahan e-mel. Salin **Auth URL**.
5. Tambah origin aplikasi Cloudflare yang lengkap, contohnya `https://relief-sekolah-cloud.nama-akaun.workers.dev`, dalam **Trusted domains / origins** Neon Auth.

Kod OTP dihantar oleh Neon Auth. Penyedia e-mel bersama Neon sesuai untuk percubaan awal dan tertakluk pada had perkhidmatannya. Untuk kegunaan sekolah secara tetap, sediakan SMTP sendiri dalam Neon Auth dan uji penghantaran kod sebelum penggunaan penuh. Kod tidak dijana atau disimpan oleh React.

### 2. Cloudflare

Dalam `wrangler.jsonc`, tukar `name` kepada nama aplikasi sendiri jika perlu. Kemudian:

```powershell
npx wrangler login
npx wrangler secret put DATABASE_URL
npx wrangler secret put NEON_AUTH_BASE_URL
npx wrangler secret put ADMIN_EMAILS
npx wrangler secret put ALLOWED_EMAILS
npm run deploy
```

Setiap arahan `secret put` meminta nilainya secara tersembunyi. `ADMIN_EMAILS`: e-mel pentadbir dipisahkan koma. `ALLOWED_EMAILS`: senarai AJK permulaan untuk dipindahkan sekali ke Neon. `ADMIN_EMAILS` menentukan pentadbir yang dilindungi. Pentadbir boleh mengimport jadual; AJK boleh mengurus relief harian. Nama sekolah boleh ditetapkan melalui `SCHOOL_NAME` dalam `wrangler.jsonc` sebelum deployment.

Untuk menambah atau membuang AJK:

1. Log masuk aplikasi menggunakan akaun pentadbir.
2. Buka menu **Pengurusan AJK**.
3. Masukkan e-mel AJK sebenar dan tekan **Tambah AJK**. Alamat dibersihkan dan huruf besar / kecil dianggap alamat yang sama; e-mel yang sudah aktif tidak diduakan.
4. Untuk membatalkan kebenaran, tekan **Buang akses** di sebelah e-mel dan sahkan. Rekod relief dan ketidakhadiran terdahulu dikekalkan.
5. AJK baharu membuka pautan aplikasi sama dan mengesahkan kod OTP melalui e-mel sendiri. Tiada jemputan e-mel dihantar oleh tindakan menambah akses; maklumkan pautan kepada AJK sendiri.

Menu dan API pengurusan ini hanya untuk pentadbir. Akaun pentadbir tidak boleh dibuang melalui menu AJK; perubahan pentadbir masih menggunakan `ADMIN_EMAILS` di Cloudflare. Senarai akses lama daripada `ALLOWED_EMAILS` dipindahkan sekali sahaja pada penggunaan senarai akses yang pertama. Selepas itu, **Neon menjadi sumber senarai AJK**; mengubah `ALLOWED_EMAILS` tidak menambah semula e-mel yang telah dibuang.

Kebenaran AJK disemak pada pelayan untuk setiap permintaan API dan sebelum permintaan OTP / pengesahan kod. Selepas akses dibuang, permintaan seterusnya ditolak walaupun JWT lama belum tamat. Paparan yang sudah terbuka tidak boleh ditarik balik dari ingatan pelayar; permintaan yang telah diterima sebelum pembatalan mungkin selesai. Penambahan semula mesti dilakukan secara jelas melalui borang. Perubahan direkodkan dalam `audit_events`; buang akses menandakan keahlian tidak aktif, bukan memadam akaun Neon Auth atau sejarah operasi.

Gunakan e-mel berasingan bagi setiap petugas supaya rekod pencipta tepat. Seseorang yang sekadar mengetahui pautan tidak boleh membaca data tanpa pengesahan dan kebenaran pelayan.

Jangan letak connection string dalam React, fail berawalan `VITE_`, GitHub atau gambar skrin. `.env.example` hanya contoh; `.env`, `.dev.vars` dan `.local` dikecualikan daripada Git.

### 3. GitHub dan kemas kini aplikasi

Simpan folder ini di GitHub. Bagi repositori projek ini, versi cloud diletakkan dalam branch **`cloud-v2`**, folder **`relief-cloud/`**. Branch `main` dan aplikasi GAS lama tidak diganti.

Workflow `.github/workflows/relief-cloud.yml` menjalankan semakan TypeScript, ujian PostgreSQL dan build. Deployment automatik ke Cloudflare memerlukan repository secrets `CLOUDFLARE_API_TOKEN` dan `CLOUDFLARE_ACCOUNT_ID`; ia tidak mengubah atau memindahkan data Google Sheets. Token perlu hak untuk mengedit Workers pada akaun sasaran. Sehingga secrets CI disediakan, deploy melalui `npm run deploy` di komputer yang sudah log masuk Wrangler. Sambungan GitHub dalam ChatGPT tidak dengan sendirinya mengaktifkan deployment automatik Cloudflare.

## Struktur dan penyimpanan

```text
src/             React, borang, import, cetakan
shared/          Jenis TypeScript, semakan pertindihan, cadangan
worker/          API Cloudflare, pengesahan, transaksi Neon
migrations/      Skema PostgreSQL
scripts/         Pelayan contoh dan migrasi
tests/           Ujian aliran transaksi dan sempadan akses
```

Pelayar → Cloudflare Worker → Neon PostgreSQL. Connection string kekal pada Worker. Sesi log masuk menggunakan cookie HttpOnly melalui proksi pada origin aplikasi, dan API mengesahkan JWT Neon menggunakan `jose`, issuer, audience serta e-mel disahkan. Senarai akses dan peranan ditentukan pada pelayan, bukan pilihan dalam pelayar.

Setiap kumpulan simpanan menggunakan satu transaksi. Penetapan untuk kelas sama atau guru bertindih ditolak. Reset dan pembatalan menyemak revisi supaya paparan lama tidak memadam perubahan orang lain. Cubaan semula rangkaian menggunakan kunci idempotensi supaya simpanan sama tidak berganda. Draf disimpan dalam `sessionStorage` bagi tab, tarikh dan pengguna; semak status simpanan selepas sambungan terputus. Log keluar atau kongsi komputer dengan berhati-hati kerana draf mengandungi nama / catatan.

Cadangan automatik ialah heuristik agihan harian; ia tidak mengetahui semua tugas luar jadual dan bukan pengoptimuman agihan bulanan. Semakan AJK masih diperlukan. Kelajuan sebenar dipengaruhi sambungan, masa Neon bangun selepas idle dan pelan akaun; belum ada jaminan prestasi penggunaan sekolah penuh.

## Semakan pembangun

```powershell
npm run check
npm test
npm run build
npx wrangler deploy --dry-run
```

Ujian menggunakan PostgreSQL sebenar melalui PGlite secara setempat: import, penulisan serentak, idempotensi, pertindihan, rollback, reset BATAL, akses pentadbir, migrasi senarai lama serta penolakan JWT yang sama selepas keahlian dibatalkan. Ujian tempatan tidak memerlukan kata laluan Neon. Ujian pelayar pembangunan dibuat berasingan; pengesahan kod e-mel sebenar perlu dilengkapkan oleh pemilik e-mel semasa percubaan aplikasi live.

Rujukan: [Cloudflare Workers static assets](https://developers.cloudflare.com/workers/static-assets/), [Neon JWT](https://neon.com/docs/auth/guides/plugins/jwt), [Neon Email OTP](https://neon.com/docs/auth/guides/plugins/email-otp).

## Lencana sekolah

`public/smk-taman-desa-2.png` ialah imej asal yang dibekalkan oleh pemilik projek. Aplikasi menggunakan fail sama pada halaman log masuk, navigasi dan cetakan, tanpa mereka semula lencana. Tukar fail serta nama sekolah dalam komponen / konfigurasi jika menyesuaikan aplikasi ini untuk sekolah lain.

## Naik taraf 2.1 — sesi, jawatan dan tracker

1. Pentadbir buka **Profil guru**, pilih tarikh kuat kuasa dan tetapkan semua Penolong Kanan, GKMP serta kaunselor. Simpan setiap profil yang disemak. Guru tanpa profil menggunakan kategori Guru biasa; sistem tidak meneka jawatan melalui nama.
2. Pilih **Sesi sekolah: Pagi / Petang**. Jadual dan rekod sedia ada dipindahkan sebagai sesi pagi. Untuk mula sesi petang, pilih Petang dahulu dan import jadual petang. Fail mesti menggunakan masa sebenar format 24 jam.
3. Jika guru sama mengajar kedua-dua sesi, padankan dengan identiti sedia ada semasa import. Jangan cipta identiti kedua untuk orang sama. Pertindihan jadual asal merentas sesi ditolak.
4. Ketidakhadiran dan reset penetapan adalah mengikut tarikh serta sesi dipilih. Jika guru tidak hadir kedua-dua sesi, rekodkan pada kedua-duanya. Pilihan sepanjang sesi hanya meliputi sesi dipilih.
5. Buka **Ringkasan guru** atau **Lihat tracker** untuk melihat guru yang sudah / belum diberi relief, pengajaran asal sehari, relief harian, mingguan dan bulanan. Kiraan merentas kedua-dua sesi bagi guru yang sama. Minggu ialah Isnin–Ahad dan bulan ialah bulan kalendar tarikh dipilih, termasuk penetapan akan datang dalam tempoh tersebut. Rekod BATAL tidak dikira.

Limiter menggunakan **pengajaran asal sahaja**, dijumlahkan bagi hari sama merentas sesi. Guru biasa dengan **7 atau lebih** waktu, GKMP dengan **5 atau lebih**, dan kaunselor dengan **3 atau lebih** tidak boleh menerima relief melalui cadangan atau pilihan manual. Guru biasa yang mempunyai 6 waktu asal tidak disekat hanya kerana relief tambahan menjadikan jumlahnya 7 atau lebih. Agihan masih mengutamakan jumlah relief harian yang lebih rendah, kemudian relief minggu berkenaan serta pengajaran asal.

PK dikecualikan daripada cadangan automatik. Pentadbir boleh membuka pilihan manual, menandakan **Tunjukkan Penolong Kanan untuk kecemasan**, dan mengisi sebab sekurang-kurangnya 10 aksara. Semakan pertindihan tetap terpakai. Sebab pengecualian disimpan bersama penetapan, identiti pencipta dan sejarah audit. AJK biasa tidak boleh menggunakan pengecualian ini.

Jawatan mempunyai sejarah tarikh kuat kuasa. Peraturan limiter mula berkuat kuasa pada tarikh migrasi 2.1; rekod sebelum tarikh itu dikekalkan untuk rujukan. Perubahan profil tidak membatalkan penetapan secara automatik; penetapan yang tidak lagi sesuai ditandakan untuk semakan.

Jalankan semua migrasi mengikut urutan: `001`, `002`, `003`, `004`. Migrasi menambah `session_absences` dan menyalin rekod lama dengan ID, status serta sebab yang sama. Jadual `absences` lama dikekalkan sebagai arkib, dengan jambatan untuk menangkap permintaan versi lama yang masih berjalan semasa deployment. Versi 2.1 menulis ketidakhadiran ke `session_absences`; laporan SQL baharu perlu menggunakan jadual itu. Tiada rekod ketidakhadiran atau relief lama dipadam.

Kedua-dua sesi menggunakan aplikasi dan database yang sama. AJK sedia ada boleh memilih kedua-dua sesi; sekatan akses AJK mengikut sesi belum diperkenalkan dalam keluaran ini. Tarikh / sesi serta draf berasingan bagi setiap tab pelayar. Penetapan boleh memerlukan muat semula jika pengguna lain mengubah data harian semasa reset.

Ketiga-tiga fasa susulan kini tersedia dalam versi 2.3: padanan partner mengajar, portal semakan guru dan bank bahan MMI. Ketua kelas murid tidak dimasukkan sebagai guru ganti.

## Naik taraf 2.2 — kecemasan, cetakan perubahan dan Guru Tambahan

### Jika guru memaklumkan kecemasan selepas relief disimpan

1. Pilih tarikh serta sesi yang betul. Dalam borang ketidakhadiran, tandakan **Kes kecemasan / perluas tempoh**.
2. Pilih guru, sebab dan tempoh. Guru yang sudah mempunyai rekod juga boleh dipilih untuk meluaskan tempoh ketidakhadiran.
3. Tekan **Pratonton kecemasan**. Semak kelas asal yang baharu memerlukan relief dan penetapan guru berkenaan yang bertindih.
4. Tandakan pengesahan, kemudian **Sahkan kecemasan**. Hanya penetapan terjejas ditandakan **BATAL**. Penetapan lain kekal, termasuk kelas asal guru ini yang telah mempunyai pengganti.
5. Tekan **Cadangkan untuk kes ini**, semak dan simpan. Butang ini menyusun waktu kes tersebut sahaja. Butang cadangan biasa masih meliputi semua waktu belum ditetapkan.
6. Jika makluman menyebut sesi lain turut terjejas, tukar ke sesi itu dan selesaikan waktu yang belum ditetapkan. Kecemasan dalam satu sesi tidak merekod ketidakhadiran sepanjang sesi lain secara automatik.

Perluasan menggunakan gabungan tempoh lama dan baharu, termasuk masa di antaranya jika kedua-dua tempoh terpisah. Tempoh tidak dipendekkan. Rekod lama ditandakan BATAL dan rekod baharu disimpan. Jika AJK lain mengubah data selepas pratonton, sistem meminta pratonton semula. Kegagalan transaksi memulihkan semua perubahan kes tersebut bersama-sama.

### Cetak relief baharu atau rekod tertentu sahaja

- **Cetak relief baharu sahaja** mencetak penetapan aktif daripada **simpanan terakhir dalam tab, tarikh, sesi dan akaun tersebut**. Ia bukan semua perubahan sejak awal hari atau sejak cetakan terakhir. Simpanan manual satu waktu juga menjadi simpanan terakhir.
- Untuk menggabungkan beberapa simpanan, tandakan kotak **Cetak** pada rekod tersimpan, kemudian **Cetak pilihan**. Butang menunjukkan bilangan yang dipilih.
- Pilih **Guru ganti untuk cetakan** untuk mengehadkan laporan kepada guru tertentu dalam skop baharu / pilihan / penuh.
- **Cetak jadual penuh** menyediakan keseluruhan jadual pada tarikh serta sesi tersebut, termasuk waktu belum ditetapkan.

Selepas pengesahan kecemasan atau reset, penanda simpanan terakhir dikosongkan sehingga relief baharu disimpan. Rekod BATAL tidak dimasukkan dalam cetakan baharu atau terpilih. Jika pilihan sudah tidak aktif, sistem meminta semakan; ia tidak menukar skop kepada jadual penuh. Cetakan hanya membaca data dan tidak mengubah penetapan, status atau masa kemas kini. Pilihan tersimpan dalam tab pelayar; apabila membuka tab lain, pilih rekod yang hendak dicetak semula.

Gunakan butang cetakan aplikasi untuk menyediakan laporan sebelum dialog pencetak dibuka. Dalam dialog itu, pilih pencetak atau **Save as PDF**.

### Tambah kaunselor atau guru praktikum tanpa jadual PDF

1. Pentadbir buka **Guru Tambahan**. Pilih **Daftar nama baharu**, atau pilih rekod sedia ada jika orang yang sama sudah pernah didaftarkan.
2. Isi nama serta kategori **Kaunselor**, **Guru praktikum** atau **Guru lain**. Kaunselor menggunakan jawatan Kaunselor; praktikum menggunakan Guru biasa. Tarikh tamat wajib bagi praktikum.
3. Pilih tarikh mula dan sesi bertugas. Tambah waktu tersedia mengikut hari, sesi dan masa sebenar. Contohnya, Isnin sesi pagi 09:00–11:00. Ulang untuk hari lain. Jangan masukkan waktu tugas kaunseling / bimbingan yang masih perlu dijalankan.
4. Secara lalai, guru hanya boleh dipilih secara manual dalam waktu tersedia. Tandakan **Benarkan cadangan automatik dalam waktu tersedia** jika pentadbir mahu sistem mencadangkannya. Tanpa waktu tersedia, guru tidak boleh diberikan relief.
5. Simpan. Nama muncul pada borang ketidakhadiran, senarai calon dan tracker bagi tarikh serta sesi yang layak. Tidak perlu import semula jadual PDF.
6. Untuk menamatkan khidmat, ubah tarikh tamat atau nyahaktifkan mulai tarikh perubahan. Identiti serta rekod relief lama dikekalkan. Perubahan ketersediaan tidak membatalkan penetapan secara senyap; semak amaran pada penetapan yang telah disimpan.

Guru Tambahan bukan akaun AJK. Akses log masuk masih diurus dalam **Pengurusan AJK**. Had 7/5/3 tetap menggunakan pengajaran asal yang terdapat dalam jadual. Tugas guru yang tidak direkod dalam jadual perlu diwakili melalui waktu tersedia dan semakan AJK.

Apabila jadual rasmi guru ini diperoleh, import dengan padanan identiti yang sama. Nama yang sepadan dipadankan; semak pratonton jika ejaan berbeza. Dalam sesi yang sudah mempunyai jadual rasmi guru tersebut, jadual rasmi digunakan menggantikan tetapan waktu Guru Tambahan. Jangan pilih Guru baharu untuk orang sama. Import seterusnya mengekalkan Guru Tambahan yang masih berkuat kuasa walaupun nama mereka tiada dalam PDF.

Pembangun: jalankan `005_emergency_extra_print.sql` selepas migrasi `001`–`004` **sebelum** menerbitkan kod 2.2. Ia menambah sejarah Guru Tambahan, ID kumpulan simpanan dan hasil resit idempotensi. Penetapan lama tidak mempunyai ID kumpulan; gunakan kotak pilihan atau cetakan penuh untuk rekod tersebut. Versi GAS / Google Sheets tidak terlibat dalam naik taraf ini.

## Naik taraf 2.3 — tiga fasa susulan siap

### 1. Partner mengajar

Pentadbir pilih sesi Pagi / Petang, kemudian buka **Partner mengajar**. Pilih dua guru, subjek, kelas serta tarikh mula. Kelas boleh dikosongkan jika padanan berkenaan terpakai kepada semua kelas subjek itu. Gunakan label subjek dan kelas yang sama seperti jadual import; huruf besar/kecil dan jarak berlebihan dinormalkan. Simpan padanan untuk setiap subjek / kelas berkaitan. Sistem tidak meneka partner berdasarkan nama atau kedudukan dalam PDF.

- Partner yang hadir dan layak mendapat keutamaan sebelum agihan biasa. Nama serta label partner dipaparkan pada kelas dan calon manual.
- Jika partner turut tidak hadir, bertindih kelas / relief lain, di luar waktu tersedia atau mencapai had 7/5/3, sistem mencari calon lain. PK kekal memerlukan pengecualian manual pentadbir.
- Tandakan **Mengajar bersama kelas yang sama pada waktu yang sama** hanya apabila benar-benar berkongsi satu kelas. Pertindihan dengan pengajaran asal partner dibenarkan hanya jika sesi, subjek, kelas serta masa mula/tamat sama tepat. Tugas di kelas lain tetap menghalang penetapan.
- Jika kedua-duanya tidak hadir dalam kelas bersama itu, sistem menggabungkannya menjadi satu waktu yang memerlukan satu pengganti. Kedua-dua nama guru asal ditunjukkan. Kelas atau kumpulan berasingan kekal memerlukan pengganti masing-masing.
- Jika terdapat beberapa penetapan lama bagi kelas bersama yang sama, sistem mengekalkannya untuk semakan AJK; ia tidak memadam atau memilih salah satu secara senyap.

Padanan adalah dua hala, mengikut sesi dan mempunyai sejarah tarikh. Gunakan **Ubah** untuk menetapkan tarikh tamat atau menyahaktifkan mulai tarikh perubahan. Satu guru tidak boleh mempunyai dua padanan bertindih bagi subjek, kelas dan tempoh yang sama. Menyimpan padanan tidak menukar penetapan relief lama. Jana cadangan baharu untuk waktu yang belum ditetapkan atau ubah pilihan manual jika perlu.

### 2. Portal peribadi semakan guru

Pentadbir buka **Pautan guru**, pilih tarikh luput dan tekan **Jana pautan** di baris guru berkenaan. Salin pautan yang dipaparkan dan berikan secara peribadi kepada guru itu. Pautan penuh hanya dipaparkan selepas dijana; jika hilang, gunakan **Jana semula**. Tindakan itu membatalkan pautan terdahulu. **Batalkan pautan** menutup akses tanpa mengubah rekod relief atau akaun AJK. Tempoh maksimum pautan baharu ialah setahun; lalai borang ialah 90 hari.

Guru boleh membuka pautan melalui telefon tanpa OTP atau akaun AJK. Pilih tarikh serta sesi untuk melihat relief sendiri, waktu, kelas, guru asal, catatan relief dan aktiviti MMI. Gunakan **Cetak relief saya**, **Hari sebelumnya / seterusnya** atau **Muat semula relief**. Penetapan BATAL tidak dipaparkan. Apabila AJK menyimpan atau membatalkan penetapan, pautan yang sama membaca rekod terkini semasa semakan berikutnya; tiada keperluan menjana pautan baharu setiap kali jadual diimport.

Portal hanya untuk membaca. Ia tidak menyediakan senarai semua guru, sebab ketidakhadiran, e-mel AJK, pilihan calon atau butang menukar penetapan. **Sesiapa yang memegang pautan boleh membaca relief guru itu**, jadi jangan siarkan pautan peribadi dalam kumpulan umum. Pautan ini ialah akses melalui pemilikan pautan, bukannya pengesahan identiti melalui e-mel.

Pautan menggunakan token rawak 32 bait daripada `crypto.getRandomValues`; hanya hash token disimpan dalam database. Token dihantar melalui header Authorization, bukan parameter URL API. Fragmen pautan tidak dihantar sebagai laluan permintaan pelayan. Token tidak ditulis dalam audit atau resit, dan tidak disimpan dalam localStorage. Halaman menggunakan `no-referrer`; respons portal menggunakan `no-store`. Amalan penjanaan token rawak, penyimpanan serta perlindungan rujukan dirujuk daripada [OWASP URL tokens](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html#url-tokens).

Semakan automatik portal **dimatikan secara lalai**. Ia dimuat semula pada pembukaan / fokus selepas data menjadi lama atau melalui butang. Guru boleh mengaktifkan semakan setiap 60 saat semasa tab aktif. Ini membantu mengurangkan semakan database yang berterusan; ia bukan jaminan tidak mencapai kuota Neon.

Konfigurasi Wrangler menambah dua binding rate limit: `PORTAL_LIMITER` (30 semakan setiap token / 60 saat) dan `PORTAL_IP_LIMITER` (300 semakan setiap IP / 60 saat). Ini had kadar permintaan mengikut lokasi Cloudflare, bukannya had penggunaan bulanan atau had global tepat. Rujukan: [Cloudflare Rate Limiting](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/). Jika binding tiada pada deployment sebenar, portal menolak akses; mod setempat tidak memerlukan binding ini.

### 3. Bank MMI dan aktiviti pada relief

Menu **Bank MMI** menyediakan enam aktiviti permulaan: literasi, bajet kelas, semakan mesej digital, peta konsep, Bahasa Inggeris dan refleksi pembelajaran. Aktiviti boleh dijalankan menggunakan bahan sekolah sedia ada. Ia ialah bahan permulaan untuk disemak guru, bukan pengganti rancangan pengajaran atau pengawasan kelas.

Pentadbir boleh menambah / menyunting tajuk, subjek, tingkatan 1–5, tempoh 5–120 minit, arahan serta pautan bahan HTTPS. Kosongkan subjek untuk aktiviti umum. Nyahaktifkan bahan bagi mengeluarkannya daripada pilihan baharu. Pautan luar perlu boleh dicapai oleh guru penerima; aplikasi tidak mengubah perkongsian Google Drive atau memuat naik fail bagi pihak pentadbir.

AJK dan pentadbir boleh menekan **MMI** pada baris relief yang sudah disimpan, memilih aktiviti dan menekan **Simpan pilihan MMI**. Cadangan hanya memaparkan aktiviti yang muat dalam tempoh waktu dan tingkatan yang dapat dibaca daripada label kelas; subjek sepadan diutamakan, diikuti aktiviti umum. Jika tingkatan tidak dapat dikenal pasti daripada label, AJK perlu menyemaknya sendiri. Cadangan ini berdasarkan peraturan dan bank bahan, tanpa API AI berbayar.

Pilihan MMI disimpan sebagai salinan untuk penetapan tersebut, muncul pada portal guru dan cetakan relief. Mengubah bank bahan kemudian tidak mengubah salinan pada relief lama. Menambah / membuang pilihan MMI tidak menukar guru ganti, status, masa kemas kini penetapan atau ID kumpulan cetakan. Jika penetapan dibatalkan dan diganti dengan rekod baharu, pilih aktiviti untuk rekod baharu itu. Ini memastikan bahan tidak dibawa ke penetapan lain tanpa semakan AJK.

### Pembangun: pemasangan versi 2.3

Jalankan semua migrasi `001` hingga `006` mengikut urutan sebelum deployment. `006_partners_portal_mmi.sql` menambah sejarah partner, rujukan kelas bersama, pautan portal, bank MMI dan salinan aktiviti. Enam bahan permulaan ditambah dengan ID tetap tanpa menggantikan bahan yang sudah ada. Migrasi tidak mendaftarkan partner sebenar atau menjana pautan guru secara automatik; pentadbir perlu melengkapkan kedua-duanya dalam aplikasi.

Tiada secret baharu diperlukan. Kekalkan secret Neon / Auth sedia ada serta dua binding rate limit dalam `wrangler.jsonc`. Kod dan migrasi diuji pada branch `dev-partners-portal-mmi` sebelum production. Ujian meliputi keutamaan partner, pertindihan / limiter, dua partner tidak hadir, kecemasan kelas bersama, salinan MMI, skop portal, luput / pembatalan pautan dan pengekalan penetapan lama. Versi Google Apps Script serta pengekstrak PDF Python kekal berasingan.

## Naik taraf 2.4 — satu pautan bersama untuk semua guru

Kongsi satu pautan berikut dengan semua guru sekolah:

[Semak relief guru](https://relief-sekolah-cloud.sparrowszeros.workers.dev/semak-relief)

Jika memasang untuk sekolah sendiri, gunakan domain aplikasi sendiri diikuti `/semak-relief`. Pentadbir boleh mendapatkan serta menyalinnya melalui menu **Pautan guru**, dalam bahagian **Satu pautan bersama untuk semua guru**. Tidak perlu menjana pautan seorang demi seorang.

1. Guru buka pautan, taip sebahagian nama dalam **Cari nama guru**, kemudian pilih nama dalam dropdown **Pilih nama guru**.
2. Sistem memaparkan waktu relief, kelas, subjek, guru asal, catatan relief dan aktiviti MMI untuk tarikh hari ini. Pilih sesi Pagi / Petang atau tarikh lain jika perlu.
3. Tandakan **Ingat nama saya pada peranti ini** untuk menyimpan identiti pilihan dan sesi dalam `localStorage` pelayar pada peranti tersebut. Tarikh tidak disimpan; pembukaan seterusnya bermula pada hari semasa. Nama yang dipaparkan dibaca daripada data jadual terkini, menggunakan identiti guru yang stabil.
4. Tekan **Lupakan nama / tukar pengguna** pada komputer dikongsi. Menyah­tandakan pilihan ingat nama juga membuang simpanan peranti, tetapi mengekalkan paparan semasa sehingga nama lain dipilih. Jika storan pelayar disekat, paparan relief tetap berfungsi dan guru memilih namanya setiap kali.
5. Gunakan **Muat semula relief** untuk mendapatkan perubahan AJK atau **Cetak relief saya** untuk mencetak guru yang sedang dipilih sahaja. Pilihan semakan automatik setiap 60 saat kekal dimatikan secara lalai.

Pemilihan nama ialah penapis paparan, **bukan pengesahan identiti**. Pemegang pautan bersama boleh memilih nama guru lain untuk melihat relief mereka. Ini ialah tingkah laku yang dipersetujui untuk perkongsian dalaman sekolah. Nama guru aktif boleh dilihat, tetapi sebab ketidakhadiran, e-mel AJK, jawatan / profil, pilihan calon serta rekod audit tidak disertakan dalam API portal. Tiada fungsi menambah, menukar, membatalkan atau reset penetapan dalam portal ini.

Senarai nama mengikut jadual yang berkuat kuasa pada tarikh serta sesi dipilih, termasuk Guru Tambahan yang masih aktif dan guru yang mempunyai penetapan relief aktif pada tarikh itu. Jika nama yang diingati tiada dalam sesi / tarikh berkenaan, portal meminta pemilihan lain atau pertukaran sesi. Ia tidak memilih guru lain secara automatik. Carian nama dibuat pada senarai dalam pelayar, tanpa pertanyaan database bagi setiap huruf yang ditaip.

**Pautan peribadi sedia ada kekal berfungsi** di `/guru#p=...` dan tetap terikat kepada guru asal, tanpa menggunakan pilihan nama yang diingati dalam portal bersama. Penjanaan semula / pembatalan pautan peribadi hanya menjejaskan pautan peribadi tersebut; ia tidak menghalang nama guru dipilih melalui portal bersama yang memang dibuka untuk semua guru.

Pembangun: tiada migrasi database, secret atau binding baharu diperlukan untuk 2.4. Jalankan semua migrasi `001`–`006` bagi pemasangan baharu. API GET `/api/shared/teachers` hanya memulangkan ID serta nama; GET `/api/shared/day` menggunakan medan laporan terhad yang sama seperti portal peribadi. Kedua-duanya menggunakan `no-store`, `no-referrer`, `noindex` dan binding `PORTAL_IP_LIMITER` sedia ada sebelum membaca database. Had 300 permintaan / IP / 60 saat turut dikongsi dengan portal peribadi. Tiada had 30 permintaan bagi semua guru secara berkumpulan ditambah, supaya penggunaan biasa daripada rangkaian sekolah yang sama tidak tersangkut pada had token peribadi.

## Pembetulan 2.4.1 — padam nama guru yang tersilap direkod tidak hadir

Pada halaman **Relief harian**, lihat bahagian **Guru telah direkod** di bawah borang ketidakhadiran. Tekan **Padam ketidakhadiran** pada nama yang tersilap, semak tarikh / sesi dalam pengesahan dan sahkan. Butang yang sama juga disediakan dalam tab **Guru tidak hadir**.

Nama itu dikeluarkan daripada senarai tidak hadir dan boleh dipilih semula dalam borang. Kelasnya yang tidak lagi memerlukan relief turut hilang daripada jadual serta cetakan aktif. Rekod ketidakhadiran dan relief berkaitan ditandakan **BATAL** untuk sejarah; rekod identiti guru dan jadual asal tidak dipadam. Penetapan guru lain dikekalkan. Draf cadangan serta pilihan cetakan untuk waktu yang sudah tidak diperlukan dibersihkan.

Jika dua partner berkongsi kelas dan seorang sahaja dikeluarkan daripada rekod tidak hadir, relief kelas bersama dikekalkan bagi partner yang masih tidak hadir. Guru ganti, ID penetapan serta salinan MMI kekal; rujukan kelas dan nama guru asal diselaraskan kepada partner yang masih memerlukan relief. Apabila tiada lagi guru asal yang tidak hadir untuk kelas itu, penetapan berkenaan ditandakan BATAL. Pembatalan mengikut tarikh serta sesi yang dipilih, menyemak revisi terkini dan dilakukan dalam satu transaksi.

Tiada migrasi database diperlukan. Pembetulan ini menggunakan operasi `absence-cancel` sedia ada, dengan butang yang lebih mudah dijumpai dan pengendalian kelas bersama.


## Versi 2.5.0 — Jadual Tambahan

Pentadbir membuka **Jadual Tambahan**, memilih sesi dan tarikh perubahan, kemudian memasukkan pengajaran mingguan yang belum ada dalam jadual induk. Borang menyokong berbilang baris, salin ke hari lain, tarikh tamat setiap entri dan pratonton sebelum **Simpan semua**. Guru mesti berada dalam jadual induk sesi berkenaan.

Draf PDF enam guru sesi petang disediakan: 24 entri / 53 waktu seminggu. Draf tidak menyimpan data secara automatik. Semak padanan nama (terutama GURU X), kelas, masa sebenar dan bilangan waktu sebelum pengesahan. Tanda X, rehat, PPK dan pengajaran induk berulang tidak dimasukkan. Draf ini ialah templat PDF rujukan Jilid 1 2027, bukan penghurai universal PDF luar jadual.

Pengajaran tambahan dikira bersama induk untuk had 7/5/3, menyekat pertindihan sebenar merentas sesi, menjadi kelas relief apabila guru tidak hadir, dan boleh dicetak serta dilihat melalui portal guru. Contoh Khamis Rosmawati: induk 5 + tambahan BJ 4 = 9 waktu. Ringkasan guru memaparkan pecahan ini.

Pratonton menunjukkan penetapan tersimpan yang menjadi tidak sah. Selepas pengesahan, hanya penetapan terjejas ditandakan BATAL; rekod ketidakhadiran dan penetapan lain dikekalkan. Entri tidak berubah mengekalkan identiti dan relief tersimpan. Perubahan mempunyai tarikh kuat kuasa; data sejarah dan sumber cetakan disimpan.

Import induk mengekalkan tambahan dan menolak pengajaran berulang/bertindih. Jika CSV baharu sudah mengandungi kelas tambahan atau guru telah berpindah, keluarkan entri tambahan berkaitan melalui pratonton dahulu. Importer kini menerima variasi masa bagi nombor waktu sama; semakan pertindihan dan waktu guru berganda masih dikuatkuasakan.

Migrasi **007_supplementary_teaching.sql** menambah jadual snapshot tambahan, entri dan sumber pelajaran berasingan. Ia tidak memadam rekod sekolah atau membuang kekangan pelajaran asal. Jalankan migrasi sebelum menerbitkan worker 2.5.0. Edisi sumber tambahan tidak muncul dalam pemilihan edisi induk. Salinan setempat menggunakan PGlite dan migrasi yang sama.
