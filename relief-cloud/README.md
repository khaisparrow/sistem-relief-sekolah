# Relief Sekolah — versi Cloud 2.0

Sistem guru ganti menggunakan **React + TypeScript**, **Cloudflare Workers** dan **Neon PostgreSQL**. Kod disimpan di GitHub. Versi Google Apps Script / Google Sheets dalam projek asal terus boleh digunakan secara berasingan.

## Apa yang boleh dibuat

- Pilih dan simpan guru tidak hadir seorang pada satu masa; sebab dalam menu pilihan serta catatan bebas, sepanjang atau sebahagian hari.
- Cadangkan guru yang tersedia berdasarkan masa sebenar, ketidakhadiran, pengajaran dan relief sedia ada. Agihan mengutamakan bilangan relief harian, kemudian beban pengajaran asal. Cadangan perlu disemak sebelum disimpan.
- Simpan penetapan secara berkumpulan atau pilih/tukar seorang guru secara manual.
- Tab Relief Harian, Ringkasan Guru, Senarai Guru Tidak Hadir serta cetakan A4 melintang.
- Reset penetapan untuk satu tarikh: rekod relief ditandakan **BATAL**, rekod ketidakhadiran kekal.
- Import jadual baharu melalui CSV / Excel / JSON; pratonton, padanan identiti guru dan tarikh kuat kuasa. Versi terdahulu disimpan untuk rujukan tarikh lama.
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
3. Jalankan SQL dalam `migrations/001_initial.sql` melalui SQL Editor Neon. Alternatif: tetapkan `DATABASE_URL` pada persekitaran Terminal dan jalankan `npm run db:migrate`.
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

Setiap arahan `secret put` meminta nilainya secara tersembunyi. `ADMIN_EMAILS`: e-mel pentadbir dipisahkan koma. `ALLOWED_EMAILS`: semua e-mel yang dibenarkan, **termasuk pentadbir**. Pentadbir boleh mengimport jadual; AJK boleh mengurus relief harian. Nama sekolah boleh ditetapkan melalui `SCHOOL_NAME` dalam `wrangler.jsonc` sebelum deployment.

Untuk menambah AJK melalui pelayar:

1. Log masuk [Cloudflare Dashboard](https://dash.cloudflare.com/), buka **Workers & Pages** dan pilih **relief-sekolah-cloud** (atau nama Worker sekolah sendiri).
2. Buka **Settings → Variables and Secrets**, kemudian sunting / gantikan nilai secret **ALLOWED_EMAILS**.
3. Masukkan senarai penuh e-mel, dipisahkan koma, termasuk pentadbir dan semua AJK yang masih perlu akses. Nilai secret lama disembunyikan, jadi simpan senarai lengkap sendiri sebelum menggantikannya.
4. Contoh format: `admin@example.com,ajk1@example.com,ajk2@example.com`. Gantikan dengan e-mel sebenar; jangan salin alamat contoh sebagai akses sebenar.
5. Tekan **Deploy** untuk menggunakan perubahan. Setiap AJK membuka pautan aplikasi sama, menggunakan e-mel sendiri dan mengesahkan kod OTP daripada peti masuk mereka.

Rujukan langkah dashboard: [Cloudflare Secrets](https://developers.cloudflare.com/workers/configuration/secrets/).

Untuk menambah AJK, kemas kini `ALLOWED_EMAILS` dengan senarai lengkap, termasuk semua pengguna sedia ada. Gunakan e-mel berasingan bagi setiap petugas supaya rekod pencipta tepat. Seorang yang sekadar mengetahui pautan tidak boleh membaca data tanpa pengesahan serta kebenaran pelayan.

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

Ujian menggunakan PostgreSQL sebenar melalui PGlite secara setempat: import, penulisan serentak, idempotensi, pertindihan, rollback, reset BATAL dan kawalan akses. Ujian tempatan tidak memerlukan kata laluan Neon. Ujian pelayar pembangunan dibuat berasingan; pengesahan kod e-mel sebenar perlu dilengkapkan oleh pemilik e-mel semasa percubaan aplikasi live.

Rujukan: [Cloudflare Workers static assets](https://developers.cloudflare.com/workers/static-assets/), [Neon JWT](https://neon.com/docs/auth/guides/plugins/jwt), [Neon Email OTP](https://neon.com/docs/auth/guides/plugins/email-otp).
