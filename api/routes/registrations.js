import express from 'express';
import db from '../database/db.js';
import { authenticateToken, requireOfficer, requireAdmin } from '../middleware/auth.js';
import { handleValidationErrors, sanitizeAll } from '../middleware/validator.js';
import { validators } from '../middleware/validators.js';
import { registrationLimiter } from '../middleware/rateLimiter.js';
import { generateTicketCode, generateQRDataURL, generateQRBuffer } from '../utils/qr.js';
import { buildTicketUrl, isMailerConfigured } from '../utils/mailer.js';
import { sendRegistrationTicketEmail } from '../utils/ticketEmail.js';
import { minutesSinceUtc } from '../database/driver.js';
import { emailMatchesPrefix } from './emailPrefixes.js';
import { toInt } from '../utils/coerce.js';
import { isNatalRegistration, normalizeParticipants, CATEGORY_LABEL, NATAL } from '../utils/natal.js';
import { usesAnakQuota, getEventUsage, syncAvailableTickets } from '../utils/capacity.js';

const router = express.Router();

/** Cek apakah kode tiket sudah dipakai di tabel tiket ATAU di pendaftaran. */
const ticketCodeTaken = async (code) => {
  const t = await db.prepare('SELECT id FROM event_tickets WHERE ticket_code = ?').get(code);
  if (t) return true;
  const r = await db.prepare('SELECT id FROM registrations WHERE ticket_code = ?').get(code);
  return Boolean(r);
};

// POST /api/registrations - Public: Create registration
router.post('/',
  registrationLimiter,
  sanitizeAll,
  validators.registration,
  handleValidationErrors,
  async (req, res) => {
    try {
      const { event_id, full_name, email, phone, organization, notes, ticket_count = 1, attendee_type,
        division, participants: rawParticipants, access_key } = req.body;
      
      // Validate phone is required
      if (!phone || phone.trim() === '') {
        return res.status(400).json({ success: false, message: 'Nomor HP wajib diisi' });
      }
      
      // Normalize phone number (remove spaces, dashes)
      const normalizedPhone = phone.replace(/[\s\-()]/g, '');
      
      // Check event exists and open
      const event = await db.prepare(`
        SELECT * FROM events WHERE id = ? AND is_active = 1
      `).get(event_id);
      
      if (!event) {
        return res.status(404).json({ success: false, message: 'Event tidak ditemukan atau sudah ditutup' });
      }
      // Ditutup manual oleh admin (tombol "Tutup Pendaftaran").
      if (Number(event.registration_open) !== 1) {
        return res.status(400).json({ success: false, message: 'Pendaftaran sudah ditutup oleh panitia', data: { field: 'registration_window' } });
      }
      // Periode registrasi (buka mulai / "buka sampai" dari admin).
      const nowMs = Date.now();
      const wib = (iso) => new Date(iso).toLocaleString('id-ID', {
        timeZone: 'Asia/Jakarta', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit',
      }) + ' WIB';
      if (event.registration_start && nowMs < Date.parse(event.registration_start)) {
        return res.status(400).json({ success: false, message: `Registrasi belum dibuka. Dibuka mulai ${wib(event.registration_start)}`, data: { field: 'registration_window' } });
      }
      if (event.registration_end && nowMs > Date.parse(event.registration_end)) {
        return res.status(400).json({ success: false, message: `Registrasi sudah ditutup sejak ${wib(event.registration_end)}`, data: { field: 'registration_window' } });
      }
      
      // Validate ticket count - batas maksimal diatur admin per event
      // (event.max_ticket_per_person), bukan angka tetap.
      const maxPerPerson = toInt(event.max_ticket_per_person, { min: 1, max: 50, fallback: 2 });

      // ---- Registrasi Natal: 1 QR untuk beberapa peserta bernama ----
      const natalMode = isNatalRegistration(event);
      let participants = null;
      if (natalMode) {
        const r = normalizeParticipants(rawParticipants, { max: NATAL.maxPeserta, registrantName: full_name });
        if (r.error) {
          return res.status(400).json({ success: false, message: r.error, data: { field: 'participants' } });
        }
        participants = r.participants;
      }

      const ticketQty = natalMode
        ? participants.length
        : toInt(ticket_count, { min: 1, max: maxPerPerson, fallback: 1 });

      // Kuota (dihitung dari tiket terdaftar, lihat utils/capacity.js):
      //   event biasa -> semua tiket memakai kuota umum (total_tickets).
      //   Natal       -> dewasa memakai kuota Natal Umum (total_tickets),
      //                  anak + pendamping anak memakai kuota Natal Anak (natal_anak_quota).
      // Admin bisa mengizinkan melebihi kapasitas (allow_over_capacity).
      const anakQty = natalMode ? participants.filter(p => usesAnakQuota(p.category)).length : 0;
      const mainQty = ticketQty - anakQty;
      const overCapacity = Number(event.allow_over_capacity) === 1;
      const usage = await getEventUsage(db, event_id);
      const mainLeft = Math.max((Number(event.total_tickets) || 0) - usage.mainUsed, 0);

      if (!overCapacity && mainQty > 0 && mainLeft < mainQty) {
        return res.status(400).json({
          success: false,
          message: natalMode
            ? (mainLeft > 0 ? `Tiket Natal Umum tidak cukup. Tersisa ${mainLeft} tiket dewasa` : 'Tiket Natal Umum sudah habis')
            : `Tiket tidak cukup. Tersisa ${mainLeft} tiket`,
          data: natalMode ? { field: 'participants' } : undefined,
        });
      }
      if (!overCapacity && anakQty > 0) {
        const left = Math.max((Number(event.natal_anak_quota) || 0) - usage.anakUsed, 0);
        if (left < anakQty) {
          return res.status(400).json({
            success: false,
            message: left > 0
              ? `Kuota Natal Anak (anak + pendamping) tidak cukup. Tersisa ${left} tempat`
              : 'Kuota Natal Anak sudah penuh',
            data: { field: 'participants' },
          });
        }
      }

      // ---- Link khusus: lewati pembatasan prefix email ----
      const bypassPrefix = !!event.special_link_key
        && typeof access_key === 'string'
        && access_key === event.special_link_key;

      // ---- Tipe peserta (khusus event Internal Astra) ----
      // Event internal meminta peserta memilih "karyawan" atau "pekerja_gedung".
      // Nilai dinormalkan ke dua opsi itu saja (abaikan nilai tak dikenal).
      const VALID_ATTENDEE = ['karyawan', 'pekerja_gedung'];
      const isInternalAstra = !!event.internal_astra;
      const normalizedAttendee = VALID_ATTENDEE.includes(attendee_type) ? attendee_type : null;
      // Event internal WAJIB memilih tipe peserta.
      if (isInternalAstra && !normalizedAttendee) {
        return res.status(400).json({
          success: false,
          message: 'Pilih tipe peserta: Karyawan Astra atau Pekerja Gedung Astra',
          data: { field: 'attendee_type', reason: 'attendee_type_required' },
        });
      }

      // ---- Pembatasan prefix email ----
      // Prefix diwajibkan bila:
      //   (a) event mencentang "Batasi Prefix Email" (perilaku lama), ATAU
      //   (b) event Internal Astra DAN peserta memilih "Karyawan Astra".
      // "Pekerja Gedung Astra" TIDAK dikenai prefix email Astra.
      const requireEmailPrefix = !bypassPrefix && (!!event.restrict_email
        || (isInternalAstra && normalizedAttendee === 'karyawan'));

      if (requireEmailPrefix) {
        const prefixes = await db.prepare(
          'SELECT prefix FROM email_prefixes WHERE is_active = 1'
        ).all();
        const list = (prefixes || []).map(p => p.prefix).filter(Boolean);

        // Tidak ada daftar prefix aktif -> tidak ada yang boleh mendaftar.
        if (!list.length) {
          return res.status(503).json({
            success: false,
            message: 'Event ini membatasi domain email, namun belum ada prefix yang diizinkan. Hubungi panitia.'
          });
        }

        if (!emailMatchesPrefix(email, list)) {
          // Daftar domain yang diizinkan SENGAJA tidak dikirim ke peserta;
          // cukup informasi bahwa email tersebut tidak dapat dipakai.
          return res.status(400).json({
            success: false,
            message: 'Email tidak dapat digunakan untuk event ini',
            data: { field: 'email', reason: 'prefix_not_allowed' },
          });
        }
      }
      
      // ---- Pembatas pendaftaran: EMAIL dan NOMOR HP (per event) ----
      // Satu orang hanya boleh mendaftar SATU KALI untuk event ini.
      // Kalau email ATAU nomor HP sudah pernah mendaftar di event yang sama,
      // pendaftaran berikutnya ditolak (siapa pun yang cocok lebih dulu).
      // Cakupan ke event_id, jadi terdaftar di event lain TIDAK berpengaruh.
      const normalizedEmail = String(email || '').trim().toLowerCase();
      const dupByEmail = await db.prepare(`
        SELECT id, phone, full_name FROM registrations
        WHERE event_id = ? AND email = ? COLLATE NOCASE AND status = 'confirmed'
      `).get(event_id, normalizedEmail);

      if (dupByEmail) {
        return res.status(400).json({
          success: false,
          message: 'Email ini sudah mendaftar pada event ini',
          data: { field: 'email', registered_name: dupByEmail.full_name, reason: 'email_taken' },
        });
      }

      const dupByPhone = await db.prepare(`
        SELECT id, email, full_name FROM registrations
        WHERE event_id = ? AND phone = ? AND status = 'confirmed'
      `).get(event_id, normalizedPhone);

      if (dupByPhone) {
        return res.status(400).json({
          success: false,
          message: 'Nomor HP ini sudah mendaftar pada event ini',
          data: { field: 'phone', registered_name: dupByPhone.full_name, reason: 'phone_taken' },
        });
      }
      
      // Generate unique ticket code (kode "utama" = tiket nomor 1)
      let ticketCode;
      let existingTicket;
      do {
        ticketCode = generateTicketCode();
        existingTicket = await db.prepare('SELECT id FROM registrations WHERE ticket_code = ?').get(ticketCode);
      } while (existingTicket);
      
      // Create registration
      let result;
      try {
        result = await db.prepare(`
          INSERT INTO registrations (ticket_code, event_id, full_name, email, phone, organization, notes, ticket_count, attendee_type, division)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(ticketCode, event_id, full_name, normalizedEmail, normalizedPhone, organization || null, notes || null, ticketQty, normalizedAttendee,
          (typeof division === 'string' && division.trim().slice(0, 100)) || null);
      } catch (e) {
        // Fallback if ticket_count/attendee_type column doesn't exist
        result = await db.prepare(`
          INSERT INTO registrations (ticket_code, event_id, full_name, email, phone, organization, notes)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `).run(ticketCode, event_id, full_name, normalizedEmail, normalizedPhone, organization || null, notes || null);
      }
      
      const registrationId = result.lastInsertRowid;

      // ---- Buat satu baris event_tickets per tiket ----
      // Tiap tiket punya kode + barcode sendiri sehingga bisa di-check-in
      // secara independen (tiket 2 dari 4 tidak dianggap "sudah check-in"
      // hanya karena tiket 1 sudah discan).
      const ticketCodes = [];
      try {
        const ticketStmts = [];
        for (let n = 1; n <= ticketQty; n++) {
          // Tiket 1 memakai kode utama (sudah dipastikan unik di tabel registrations)
          let code = ticketCode;
          if (n > 1) {
            do { code = generateTicketCode(); }
            while (await ticketCodeTaken(code));
          }
          ticketCodes.push(code);
          // Natal: tiket menyimpan data peserta (nama, kategori, dll).
          // Non-Natal: tiket 1 atas nama pendaftar, sisanya tanpa nama (seperti sebelumnya).
          const p = participants?.[n - 1];
          ticketStmts.push({
            sql: `INSERT INTO event_tickets (registration_id, event_id, ticket_code, ticket_no, status, check_in_status,
                    attendee_name, category, relation, age, gender, details)
                  VALUES (?, ?, ?, ?, 'confirmed', 'pending', ?, ?, ?, ?, ?, ?)`,
            args: [registrationId, event_id, code, n,
              p ? p.name : (n === 1 ? full_name : null),
              p?.category ?? null, p?.relation ?? null, p?.age ?? null, p?.gender ?? null, p?.details ?? null],
          });
        }
        await db.batch(ticketStmts, 'write');
      } catch (e) {
        // Jangan gagalkan pendaftaran kalau tabel tiket bermasalah —
        // peserta tetap harus mendapat tiketnya (minimal tiket utama).
        console.error('Create event_tickets error:', e);
        ticketCodes.length = 0;
        ticketCodes.push(ticketCode);
      }
      
      // Hitung ulang available_tickets dari tiket terdaftar (Natal: hanya dewasa;
      // anak + pendamping dihitung di kuota Natal Anak). Tidak memakai
      // "available - n" supaya tidak melenceng saat kapasitas diedit.
      try {
        await syncAvailableTickets(db, event_id);
      } catch (e) {
        console.error('Sync available_tickets error:', e);
      }
      
      // Generate QR codes. Natal: SATU QR (kode utama) untuk semua peserta;
      // event biasa: satu QR per tiket seperti sebelumnya.
      const qrCodes = await Promise.all(
        (natalMode ? [ticketCode] : ticketCodes).map(code => generateQRDataURL(code))
      );

      const participantList = participants?.map(p => ({
        name: p.name, category: p.category, category_label: CATEGORY_LABEL[p.category],
      })) || null;

      // Kirim email e-tiket (kegagalan email tidak membatalkan pendaftaran).
      // Hasilnya dicatat di registrations.email_* agar admin bisa kirim ulang.
      const emailResult = await sendRegistrationTicketEmail(registrationId);
      
      res.status(201).json({
        success: true,
        message: 'Pendaftaran berhasil',
        data: {
          id: registrationId,
          ticket_code: ticketCode,
          ticket_count: ticketQty,
          qr_code: qrCodes[0],
          ticket_codes: natalMode ? [ticketCode] : ticketCodes,
          qr_codes: qrCodes,
          single_qr: natalMode,
          participants: participantList,
          ticket_url: buildTicketUrl(ticketCode),
          email_sent: emailResult.sent,
          email_error: emailResult.sent ? null : emailResult.error,
          email_configured: isMailerConfigured(),
          event: { name_id: event.name_id, name_en: event.name_en, event_date: event.event_date }
        }
      });
    } catch (err) {
      console.error('Registration error:', err);
      res.status(500).json({ success: false, message: 'Server error' });
    }
  }
);

// Helper: cari tiket pada tabel event_tickets, dengan fallback ke baris
// `registrations` lama yang belum punya baris tiket (mis. data sebelum
// migrasi, atau pendaftaran yang gagal membuat baris tiket).
async function findTicket(code) {
  const ticket = await db.prepare('SELECT * FROM event_tickets WHERE ticket_code = ?').get(code);
  if (ticket) {
    const registration = await db.prepare(`
      SELECT r.*, e.name_id as event_name_id, e.name_en as event_name_en,
             e.event_date, e.location, e.poster_path, e.event_concept, e.natal_anak_enabled
      FROM registrations r
      JOIN events e ON r.event_id = e.id
      WHERE r.id = ?
    `).get(ticket.registration_id);
    if (registration) return { registration, ticket };
  }

  const registration = await db.prepare(`
    SELECT r.*, e.name_id as event_name_id, e.name_en as event_name_en,
           e.event_date, e.location, e.poster_path, e.event_concept, e.natal_anak_enabled
    FROM registrations r
    JOIN events e ON r.event_id = e.id
    WHERE r.ticket_code = ?
  `).get(code);
  if (registration) return { registration, ticket: null };
  return null;
}

// GET /api/registrations/ticket/:code - Public: Get ticket by code
router.get('/ticket/:code', validators.ticketCode, handleValidationErrors, async (req, res) => {
  try {
    const { code } = req.params;
    
    const found = await findTicket(code);
    if (!found) {
      return res.status(404).json({ success: false, message: 'Ticket not found' });
    }
    const { registration, ticket } = found;
    
    const qrCode = await generateQRDataURL(code);
    
    // Sertakan daftar semua tiket pada pendaftaran ini supaya halaman e-tiket
    // bisa menampilkan "Tiket 2 dari 4" beserta statusnya.
    const siblingTickets = await db.prepare(`
      SELECT ticket_code, ticket_no, check_in_status, checked_in_at, attendee_name, category
      FROM event_tickets
      WHERE registration_id = ?
      ORDER BY ticket_no ASC
    `).all(registration.id);

    res.json({
      success: true,
      data: {
        ...registration,
        // Natal: satu QR mewakili semua peserta pendaftaran ini.
        single_qr: isNatalRegistration(registration),
        qr_code: qrCode,
        ticket_count: registration.ticket_count || siblingTickets.length || 1,
        current_ticket_no: ticket?.ticket_no ?? 1,
        current_ticket_status: ticket?.check_in_status ?? registration.check_in_status,
        tickets: siblingTickets,
      }
    });
  } catch (err) {
    console.error('Ticket fetch error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// GET /api/registrations/ticket/:code/qr.png - Public: Download QR code as PNG
router.get('/ticket/:code/qr.png', validators.ticketCode, handleValidationErrors, async (req, res) => {
  try {
    const { code } = req.params;
    
    const found = await findTicket(code);
    if (!found) {
      return res.status(404).json({ success: false, message: 'Ticket not found' });
    }
    
    const buffer = await generateQRBuffer(code);
    
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Content-Disposition', `attachment; filename="tiket-${code}.png"`);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(buffer);
  } catch (err) {
    console.error('QR download error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// GET /api/registrations/event/:eventId - Admin: Get registrations by event
router.get('/event/:eventId', authenticateToken, requireOfficer, async (req, res) => {
  try {
    const { eventId } = req.params;
    const registrations = await db.prepare(`
      SELECT * FROM registrations WHERE event_id = ? ORDER BY created_at DESC
    `).all(eventId);
    
    res.json({ success: true, data: registrations });
  } catch (err) {
    console.error('Registrations fetch error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

const EMAIL_STATUS_LABEL = { sent: 'Terkirim', failed: 'Gagal', skipped: 'Tidak dikirim' };

// POST /api/registrations/admin/:id/resend-email - Admin: kirim ulang email e-tiket.
// Jeda minimal antar percobaan per pendaftaran supaya tombol tidak dipakai spam.
const RESEND_COOLDOWN_SECONDS = 30;
router.post('/admin/:id/resend-email', authenticateToken, requireAdmin, validators.idParam, handleValidationErrors,
  async (req, res) => {
    try {
      const { id } = req.params;
      const reg = await db.prepare(
        'SELECT id, email, status, email_last_attempt_at FROM registrations WHERE id = ?'
      ).get(id);
      if (!reg) return res.status(404).json({ success: false, message: 'Pendaftaran tidak ditemukan' });
      if (reg.status === 'cancelled') {
        return res.status(400).json({ success: false, message: 'Pendaftaran sudah dibatalkan' });
      }
      if (!reg.email) return res.status(400).json({ success: false, message: 'Pendaftar tidak punya alamat email' });
      if (!isMailerConfigured()) {
        return res.status(503).json({ success: false, message: 'Email belum dikonfigurasi di server (SMTP / Resend)' });
      }

      const lastMin = minutesSinceUtc(reg.email_last_attempt_at);
      if (typeof lastMin === 'number' && lastMin * 60 < RESEND_COOLDOWN_SECONDS) {
        const wait = Math.max(1, Math.ceil(RESEND_COOLDOWN_SECONDS - lastMin * 60));
        return res.status(429).json({ success: false, message: `Tunggu ${wait} detik sebelum mengirim ulang` });
      }

      const result = await sendRegistrationTicketEmail(reg.id);
      const updated = await db.prepare(`
        SELECT email_status, email_error, email_attempts, email_sent_at, email_last_attempt_at
        FROM registrations WHERE id = ?
      `).get(reg.id);

      if (!result.sent) {
        return res.status(502).json({
          success: false,
          message: `Email gagal dikirim: ${result.error || 'tidak diketahui'}`,
          data: updated,
        });
      }
      res.json({ success: true, message: `Email tiket terkirim ke ${reg.email}`, data: updated });
    } catch (err) {
      console.error('Resend ticket email error:', err);
      res.status(500).json({ success: false, message: 'Server error' });
    }
  }
);

// GET /api/registrations/admin/all - Admin: Get all registrations with event info
router.get('/admin/all', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const { event_id } = req.query;
    
    let query = `
      SELECT r.*, e.name_id as event_name_id, e.name_en as event_name_en, e.event_date
      FROM registrations r
      JOIN events e ON r.event_id = e.id
    `;
    
    if (event_id) {
      query += ` WHERE r.event_id = ?`;
      const registrations = await db.prepare(query + ' ORDER BY r.created_at DESC').all(event_id);
      const all = registrations;
      // Sertakan daftar tiket per pendaftaran (kode + status check-in per tiket)
      for (const r of all) {
        r.tickets = await db.prepare(`
          SELECT ticket_code, ticket_no, check_in_status, checked_in_at
          FROM event_tickets WHERE registration_id = ? ORDER BY ticket_no ASC
        `).all(r.id);
      }
      return res.json({ success: true, data: all });
    }
    
    const registrations = await db.prepare(query + ' ORDER BY r.created_at DESC').all();
    for (const r of registrations) {
      r.tickets = await db.prepare(`
        SELECT ticket_code, ticket_no, check_in_status, checked_in_at
        FROM event_tickets WHERE registration_id = ? ORDER BY ticket_no ASC
      `).all(r.id);
    }
    res.json({ success: true, data: registrations });
  } catch (err) {
    console.error('Admin registrations error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// GET /api/registrations/admin/export/:eventId - Admin: Export registrations as CSV
router.get('/admin/export/:eventId', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const { eventId } = req.params;
    
    const event = await db.prepare('SELECT name_en FROM events WHERE id = ?').get(eventId);
    if (!event) {
      return res.status(404).json({ success: false, message: 'Event not found' });
    }
    
    const registrations = await db.prepare(`
      SELECT id, ticket_code, full_name, email, phone, organization, division, attendee_type, ticket_count,
             status, check_in_status, created_at, email_status
      FROM registrations 
      WHERE event_id = ? 
      ORDER BY created_at ASC
    `).all(eventId);

    // Ambil semua tiket event ini sekali saja, lalu kelompokkan per pendaftaran
    const allTickets = await db.prepare(`
      SELECT registration_id, ticket_code, ticket_no, check_in_status, checked_in_at,
             attendee_name, category, relation, age, gender, details
      FROM event_tickets WHERE event_id = ? ORDER BY ticket_no ASC
    `).all(eventId);
    const ticketsByReg = new Map();
    for (const t of allTickets) {
      if (!ticketsByReg.has(t.registration_id)) ticketsByReg.set(t.registration_id, []);
      ticketsByReg.get(t.registration_id).push(t);
    }
    
    // Generate CSV - satu baris per TIKET (bukan per pendaftaran) supaya
    // rekap kehadiran per orang bisa dilakukan langsung di Excel.
    const headers = ['Kode Tiket', 'No Tiket', 'Nama Pendaftar', 'Email', 'Status Email', 'No HP', 'Organisasi', 'Divisi', 'Tipe Peserta',
      'Nama Peserta', 'Kategori', 'Hubungan', 'Umur', 'JK', 'Nama Panggilan', 'Alergi',
      'Status', 'Check-in', 'Waktu Check-in', 'Tanggal Daftar'];
    const parseDetails = (s) => { try { return JSON.parse(s || '{}') || {}; } catch { return {}; } };
    const rows = registrations.flatMap(r => {
      const list = ticketsByReg.get(r.id);
      const tickets = list?.length
        ? list
        // Fallback: pendaftaran tanpa baris tiket -> pakai kode utama.
        : [{ ticket_code: r.ticket_code, ticket_no: 1, check_in_status: r.check_in_status, checked_in_at: null }];
      const attendeeLabel = r.attendee_type === 'karyawan' ? 'Karyawan Astra'
        : r.attendee_type === 'pekerja_gedung' ? 'Pekerja Gedung Astra'
        : '-';
      return tickets.map(t => {
        const d = parseDetails(t.details);
        return [
        t.ticket_code,
        `${t.ticket_no || 1}/${r.ticket_count || 1}`,
        r.full_name,
        r.email,
        EMAIL_STATUS_LABEL[r.email_status] || '-',
        r.phone || '-',
        r.organization || '-',
        r.division || '-',
        attendeeLabel,
        t.attendee_name || '-',
        CATEGORY_LABEL[t.category] || '-',
        t.relation || '-',
        t.age ?? '-',
        t.gender || '-',
        d.nickname || '-',
        d.allergies || '-',
        r.status,
        t.check_in_status === 'checked_in' ? 'Hadir' : 'Pending',
        t.checked_in_at || '-',
        r.created_at
      ];
      });
    });
    
    const csv = [
      headers.join(','),
      ...rows.map(r => r.map(v => `"${String(v ?? '')}"`).join(','))
    ].join('\n');
    
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="registrations-${event.name_en.replace(/\s+/g, '-')}.csv"`);
    res.send('\uFEFF' + csv); // BOM for Excel UTF-8
  } catch (err) {
    console.error('Export error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

export default router;
