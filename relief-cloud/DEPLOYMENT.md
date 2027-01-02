# Deployment percubaan

- Aplikasi: https://relief-sekolah-cloud.sparrowszeros.workers.dev
- GitHub: https://github.com/khaisparrow/sistem-relief-sekolah/tree/cloud-v2/relief-cloud
- Worker Cloudflare: `relief-sekolah-cloud`
- Projek Neon: `relief-sekolah-cloud` (`aged-star-88273621`), Singapore, PostgreSQL 17
- Database: `relief`, branch `production`
- Pengesahan: Neon Auth, kod e-mel; peranan ditentukan oleh Worker.

Pentadbir awal menggunakan e-mel pemilik akaun Neon / GitHub yang disambungkan. E-mel sebenar disimpan dalam Worker secrets, bukan fail ini. Log masuk pertama serta penerimaan OTP perlu diuji oleh pemilik e-mel. Untuk memberi atau membatalkan akses AJK, pentadbir menggunakan menu **Pengurusan AJK** dalam aplikasi. Senarai lama `ALLOWED_EMAILS` dipindahkan sekali ke Neon; selepas itu menu ini mengurus keahlian terus dalam pangkalan data. Akaun pentadbir kekal ditentukan oleh `ADMIN_EMAILS` dan dilindungi daripada dibuang melalui menu ini.

Skema pangkalan data telah dipasang. Jadual dan rekod yang telah dimasukkan melalui aplikasi cloud dikekalkan semasa naik taraf. Pemindahan keseluruhan sejarah Google Sheets belum dilakukan. Data contoh hanya digunakan dalam PostgreSQL setempat. Jadual sesi petang perlu diimport selepas memilih sesi Petang.

Semakan: TypeScript, build, ujian PostgreSQL / akses, aliran pelayar dua akaun setempat dan paparan login live. API live memerlukan pengesahan. Belum ada ujian beban penggunaan sekolah penuh atau pengesahan OTP live oleh pemilik e-mel.

Penerbitan awal dibuat menggunakan Wrangler pada komputer yang sudah disambungkan. Deployment automatik daripada GitHub memerlukan konfigurasi secrets CI dalam README. Penyedia e-mel bersama Neon masih digunakan untuk percubaan; sediakan SMTP sekolah sebelum penggunaan penuh.

Migrasi `002_coordinator_access.sql` menambah jadual keahlian AJK dan penanda pemindahan awal. Migrasi telah diuji pada branch Neon `dev-ajk-access` sebelum dipasang pada production. Branch pembangunan ini dikekalkan berasingan untuk semakan seterusnya. Lencana sekolah menggunakan imej asal yang dibekalkan pemilik projek.

Versi 2.1 menambah pemisahan sesi pagi/petang, profil jawatan bertarikh, limiter pengajaran asal 7/5/3, pengecualian PK oleh pentadbir dan tracker agihan. Migrasi `003` serta `004` diuji pada branch `dev-sessions-limiter` sebelum production. Jadual sedia ada kekal sesi pagi; pentadbir perlu menetapkan jawatan sebenar melalui Profil guru dan mengimport jadual petang sendiri. Panduan 2.1 dalam README menerangkan jadual ketidakhadiran baharu dan fasa seterusnya.

Versi 2.2 menambah pratonton / pengesahan ketidakhadiran kecemasan, pembatalan hanya penetapan terjejas, cadangan berskop kepada kes, cetakan simpanan terakhir / pilihan / guru tertentu serta Guru Tambahan untuk kaunselor dan praktikum. Migrasi `005` diuji dahulu pada branch Neon `dev-emergency-extra-teachers`, termasuk pertanyaan snapshot sebenar, sebelum production. Migrasi hanya menambah struktur; ia tidak mengubah baris ketidakhadiran atau penetapan lama. Semakan PostgreSQL setempat meliputi rollback, resit cubaan semula, pertindihan sebenar merentas sesi, identiti guru selepas import dan cetakan yang tidak menulis data. Ujian pelayar meliputi kecemasan, cetakan 3 / 1 / 2 rekod, penetapan kaunselor manual dan paparan telefon. Log masuk OTP live masih memerlukan pemilik e-mel; data operasi tidak digunakan untuk rekod ujian.

Versi 2.3 melengkapkan partner mengajar, portal semakan guru dan bank bahan MMI. Migrasi `006` diuji pada branch `dev-partners-portal-mmi` (`br-winter-wave-brxc51g4`) serta PostgreSQL setempat sebelum production. Partner sebenar dan pautan guru perlu didaftarkan pentadbir selepas deployment. Enam aktiviti MMI permulaan disediakan; tiada panggilan model AI atau secret baharu. Portal ialah akses peribadi melalui token pautan, boleh luput / dibatalkan dan hanya membaca relief guru berkenaan. Binding Cloudflare `PORTAL_LIMITER` dan `PORTAL_IP_LIMITER` diperlukan untuk portal sebenar. Semakan meliputi TypeScript, build, 51 ujian, aliran pelayar partner → kecemasan kedua-dua guru → satu pengganti kelas bersama → MMI → portal → pembatalan pautan serta cetakan dua rekod yang mengekalkan ID penetapan. Tidak ada rekod ujian dimasukkan ke production.

Versi 2.4 menambah `/semak-relief`, satu pautan bersama yang dipersetujui pemilik sekolah. Guru boleh mencari / memilih nama, mengingati identiti serta sesi pada peranti dan mencetak relief guru yang dipilih. Tiada OTP diperlukan; pemilihan nama bukan pengesahan identiti. API awam hanya memulangkan senarai nama dan medan laporan relief terhad, tanpa sebab ketidakhadiran atau e-mel AJK, serta tidak mempunyai operasi tulis. Pautan peribadi `/guru#p=...` kekal berasingan dan tidak dipengaruhi pilihan nama peranti. Tiada migrasi atau perubahan rekod operasi dilakukan. Ujian pelayar meliputi carian, pertukaran guru, penyimpanan / pelupaan pilihan, sesi, cetakan, storan disekat, paparan telefon dan regresi pautan peribadi. Had kadar IP portal sedia ada dikekalkan. TypeScript, build dan 58 ujian PostgreSQL / akses lulus.

Versi 2.4.1 menambah senarai Guru telah direkod serta butang Padam ketidakhadiran terus pada halaman relief, dan menyamakan tindakan dalam tab Guru tidak hadir. Pembatalan mengekalkan sejarah BATAL, menyemak revisi dan membersihkan draf / pilihan cetakan yang sudah tidak relevan. Penetapan kelas bersama dirujuk semula kepada partner yang masih tidak hadir sambil mengekalkan ID, guru ganti dan MMI. Tiada migrasi database atau pembatalan rekod produksi dilakukan sebagai ujian. TypeScript dan 64 ujian lulus; ujian pelayar meliputi pembatalan dialog, pemadaman nama, pengekalan penetapan lain, input semula guru, draf cadangan, kedua-dua lokasi butang, cetakan dan telefon.


### Kemas kini 2.5.0

1. Uji migrasi 007 pada branch salinan production dahulu.
2. Jalankan migrasi 007 pada production, kemudian build dan deploy worker baharu. Migrasi hanya menambah struktur; draf PDF tidak disimpan ke production.
3. Log masuk sebagai pentadbir. Untuk sesi petang, import CSV induk dahulu, kemudian buka Jadual Tambahan dan isi draf enam guru.
4. Semak 24 entri / 53 waktu, padanan GURU X dan tarikh kuat kuasa. Pratonton dan pengesahan diperlukan sebelum sebarang perubahan penetapan dibuat.
5. Build dan ujian mesti lulus; sahkan endpoint baharu memerlukan log masuk/pentadbir dan semakan portal masih berfungsi.
