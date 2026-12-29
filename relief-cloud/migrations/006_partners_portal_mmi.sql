CREATE TABLE IF NOT EXISTS teaching_partner_versions (
 rule_id text NOT NULL,effective_on date NOT NULL,active_until date NOT NULL,
 session_id text NOT NULL CHECK(session_id IN ('pagi','petang')),
 teacher_a text NOT NULL REFERENCES teachers(id),teacher_b text NOT NULL REFERENCES teachers(id),
 subject text NOT NULL,class_label text NOT NULL DEFAULT '',co_teach boolean NOT NULL DEFAULT false,
 enabled boolean NOT NULL DEFAULT true,version integer NOT NULL,
 updated_by text NOT NULL,updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(rule_id,effective_on),CHECK(teacher_a<>teacher_b),CHECK(active_until>=effective_on)
);
ALTER TABLE assignments ADD COLUMN IF NOT EXISTS covered_lesson_ids text[] NOT NULL DEFAULT '{}';
CREATE TABLE IF NOT EXISTS mmi_materials (
 id text PRIMARY KEY,title text NOT NULL,subject text NOT NULL DEFAULT '',levels integer[] NOT NULL,
 duration integer NOT NULL CHECK(duration BETWEEN 5 AND 120),instructions text NOT NULL,
 url text NOT NULL DEFAULT '',enabled boolean NOT NULL DEFAULT true,version integer NOT NULL DEFAULT 1,
 updated_by text NOT NULL,updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS assignment_mmi (
 assignment_id text PRIMARY KEY REFERENCES assignments(id),snapshot jsonb,version integer NOT NULL DEFAULT 1,
 updated_by text NOT NULL,updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS teacher_portal_links (
 teacher_id text PRIMARY KEY REFERENCES teachers(id),token_hash text NOT NULL UNIQUE,
 enabled boolean NOT NULL DEFAULT true,valid_until timestamptz NOT NULL,version integer NOT NULL DEFAULT 1,
 updated_by text NOT NULL,updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO mmi_materials(id,title,subject,levels,duration,instructions,updated_by) VALUES
 ('MMI-LITERASI','Baca, ringkas dan soal','',ARRAY[1,2,3,4,5],20,'Pilih satu petikan pendek daripada buku teks yang dibenarkan. Murid membaca selama 5 minit, menulis tiga isi penting, kemudian membina dua soalan berserta jawapan. Bincangkan beberapa jawapan bersama guru.','system'),
 ('MMI-NUMERASI','Bajet aktiviti kelas','MAT',ARRAY[1,2,3,4,5],25,'Dalam kumpulan kecil, rancang bajet RM100 untuk aktiviti kelas. Senaraikan lima keperluan, anggarkan kuantiti serta harga seunit, kira jumlah dan baki. Bandingkan dua pilihan perbelanjaan dan jelaskan pilihan yang lebih sesuai. Guru menyemak pengiraan.','system'),
 ('MMI-DIGITAL','Semak sebelum kongsi','',ARRAY[1,2,3,4,5],20,'Guru memberi satu situasi mesej yang belum disahkan tanpa menggunakan maklumat peribadi sebenar. Murid menyenaraikan tiga perkara yang perlu disemak sebelum berkongsi, menulis contoh respons yang bertanggungjawab dan menerangkan cara mendapatkan bantuan guru.','system'),
 ('MMI-PETA','Peta konsep ulang kaji','',ARRAY[1,2,3,4,5],20,'Murid memilih satu tajuk yang telah dipelajari dalam subjek waktu ini. Bina peta konsep dengan sekurang-kurangnya lima istilah dan hubungannya. Tukar hasil dengan rakan untuk menyemak istilah menggunakan buku teks. Catat satu perkara yang masih belum difahami.','system'),
 ('MMI-ENGLISH','Describe and improve','BI',ARRAY[1,2,3,4,5],20,'Choose an ordinary classroom object. Write five descriptive sentences, then improve each sentence with a suitable adjective or detail. Exchange work with a partner and check spelling using an approved dictionary. Share two improved sentences with the teacher.','system'),
 ('MMI-REFLEKSI','Kad keluar pembelajaran','',ARRAY[1,2,3,4,5],10,'Murid menulis tiga perkara yang dipelajari minggu ini, dua soalan yang masih ada dan satu tindakan ulang kaji. Guru memilih beberapa soalan untuk dibincangkan. Murid menyimpan kad sebagai panduan ulang kaji sendiri.','system')
ON CONFLICT(id) DO NOTHING;
