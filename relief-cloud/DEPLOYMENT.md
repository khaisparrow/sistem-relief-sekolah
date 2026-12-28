# Deployment percubaan

- Aplikasi: https://relief-sekolah-cloud.sparrowszeros.workers.dev
- GitHub: https://github.com/khaisparrow/sistem-relief-sekolah/tree/cloud-v2/relief-cloud
- Worker Cloudflare: `relief-sekolah-cloud`
- Projek Neon: `relief-sekolah-cloud` (`aged-star-88273621`), Singapore, PostgreSQL 17
- Database: `relief`, branch `production`
- Pengesahan: Neon Auth, kod e-mel; peranan ditentukan oleh Worker.

Pentadbir awal menggunakan e-mel pemilik akaun Neon / GitHub yang disambungkan. E-mel sebenar disimpan dalam Worker secrets, bukan fail ini. Log masuk pertama serta penerimaan OTP perlu diuji oleh pemilik e-mel. Untuk memberi akses kepada AJK lain, kemas kini `ALLOWED_EMAILS` dalam Worker dengan senarai penuh seperti diterangkan dalam README.

Skema pangkalan data telah dipasang. Data jadual dan rekod operasi Google Sheets belum diimport atau dipindahkan. Import fail jadual melalui aplikasi selepas log masuk. Data contoh hanya digunakan dalam PostgreSQL setempat.

Semakan: TypeScript, build, ujian PostgreSQL / akses, aliran pelayar dua akaun setempat dan paparan login live. API live memerlukan pengesahan. Belum ada ujian beban penggunaan sekolah penuh atau pengesahan OTP live oleh pemilik e-mel.

Penerbitan awal dibuat menggunakan Wrangler pada komputer yang sudah disambungkan. Deployment automatik daripada GitHub memerlukan konfigurasi secrets CI dalam README. Penyedia e-mel bersama Neon masih digunakan untuk percubaan; sediakan SMTP sekolah sebelum penggunaan penuh.
