// Konfigurasi bawaan tampilan website (mengikuti desain Canva "Landing Page").
// Admin dapat mengubah semuanya di Admin → Tampilan Website; nilai yang
// tersimpan di server digabung (deep merge) di atas nilai bawaan ini.
//
// Teks bisa berupa string atau { id, en } (EN opsional, jatuh ke ID).

export const FONT_CATALOG = [
  // Pengganti gratis untuk font desain (Bryndan Write / DO Sans berlisensi Canva)
  { family: 'Patrick Hand', note: 'Mirip Bryndan Write (tulisan tangan rapi)' },
  { family: 'Gaegu', note: 'Mirip DO Sans (judul tulisan tangan)' },
  { family: 'Gochi Hand', note: 'Tulisan tangan tebal' },
  { family: 'Short Stack', note: 'Tulisan tangan membulat' },
  { family: 'Delius', note: 'Tulisan tangan santai' },
  { family: 'Mali', note: 'Tulisan tangan modern' },
  { family: 'Itim', note: 'Membulat, ramah' },
  { family: 'Sniglet', note: 'Membulat tebal' },
  { family: 'Fredoka', note: 'Membulat modern' },
  { family: 'Amatic SC', note: 'Tinggi & tipis' },
  { family: 'Caveat', note: 'Tulisan tangan sambung' },
  { family: 'Poppins', note: 'Sans modern (isi teks desain)' },
  { family: 'Inter', note: 'Sans netral' },
  { family: 'Nunito', note: 'Sans membulat' },
  { family: 'Montserrat', note: 'Sans geometris' },
];

export const DEFAULT_SITE = {
  version: 1,

  fonts: {
    // Menu, judul kartu, label form, tombol (desain: Bryndan Write)
    heading: { source: 'google', family: 'Patrick Hand', asset: '' },
    // Judul besar, countdown, kartu tema (desain: DO Sans)
    display: { source: 'google', family: 'Gaegu', asset: '' },
    // Isi teks & placeholder (desain: Poppins)
    body: { source: 'google', family: 'Poppins', asset: '' },
  },

  colors: {
    text: '#5B3A29',
    muted: '#8D9196',
    button: '#5C3A2E',
    buttonText: '#FFF4DF',
    pill: '#FFF1D6',
    pillText: '#8B2E2E',
    accent: '#F6C445',
    nav: '#C9D8DD',
    navActive: '#EEF3F7',
    card: '#E6EDF4',
    featured: '#A9D0F5',
    featuredBorder: '#A8D8E0',
    input: '#FFFFFF',
  },

  background: {
    // gradient | swirl | solid | image
    type: 'swirl',
    gradient: ['#9CCBF5', '#F8EDB8', '#A6D3F7'],
    solid: '#FBEFCF',
    swirl: '#8FD3E0',
    image: '',
    overlay: 0,
    doodles: true,
    // none | snow | confetti | fireworks
    animation: 'none',
  },

  nav: {
    logo: '',
    show_language: true,
    items: [
      { id: 'upcoming', label: { id: 'Upcoming Event', en: 'Upcoming Event' }, to: '/', visible: true },
      { id: 'gallery', label: { id: 'Gallery', en: 'Gallery' }, to: '/gallery', visible: true },
      { id: 'about', label: { id: 'Get to Know PKAG', en: 'Get to Know PKAG' }, to: '/about', visible: true },
      { id: 'help', label: { id: 'Help & Support', en: 'Help & Support' }, to: '/help', visible: true },
    ],
  },

  footer: { visible: true, text: { id: '© PKAG ASTRA', en: '© PKAG ASTRA' } },

  pages: {
    home: {
      sections: [
        {
          id: 'home-upcoming', type: 'upcoming', visible: true,
          kicker: "What's happening at PKAG?",
          title: 'UPCOMING EVENT!!',
          subtitle: 'BE OUR PART OF NEXT-BEST MOMENT TO WORSHIP-PRAISE-AND SERVICE TOGETHER FOR THE GLORY OF GOD!',
          banner: 'STAY TUNE - {date}',
          button: 'BOOK YOUR SEAT!',
          button_target: 'register',
          cards: [
            { id: 'c-worship', source: 'custom', title: 'WORSHIP NIGHT', image: '', badge: 'COMING SOON', link: '' },
            { id: 'c-featured', source: 'event', event_id: '', featured: true },
            { id: 'c-retreat', source: 'custom', title: 'RETREAT', image: '', badge: 'COMING SOON', link: '' },
          ],
        },
        {
          id: 'home-highlights', type: 'highlights', visible: true,
          countdown_visible: true,
          countdown_title: 'EVENT COUNTDOWN',
          countdown_side: 'STAY TUNE & BOOK YOUR SEAT!',
          countdown_target: 'featured',
          countdown_event_id: '',
          countdown_date: '',
          countdown_seconds: false,
          countdown_image: '',
          theme_visible: true,
          theme_title: "WHAT'S OUR THEME?",
          theme_button: 'GET TO KNOW CHRISTMAS MORE!',
          theme_link: '/about',
          theme_side: 'BE PART OF OUR JOURNEY!',
          theme_image: '',
        },
        { id: 'home-gallery', type: 'gallery', visible: false, title: 'GALLERY', subtitle: '', limit: 8, button: 'SEE ALL PHOTOS' },
        { id: 'home-events', type: 'events', visible: false, title: 'ALL EVENTS', subtitle: '' },
      ],
    },

    about: {
      sections: [
        {
          id: 'about-hero', type: 'hero', visible: true,
          kicker: 'Get to know', title: 'PKAG', align: 'left',
          subtitle: 'Persekutuan Kristiani Astra Group',
        },
        {
          id: 'about-story', type: 'text', visible: true,
          title: 'OUR STORY', image: '', image_side: 'right',
          body: 'Ceritakan sejarah dan visi PKAG di sini. Teks ini dapat diubah di Admin → Tampilan Website → Get to Know PKAG.',
          button: '', link: '',
        },
        {
          id: 'about-events', type: 'cards', visible: true,
          title: 'OUR EVENTS', subtitle: '',
          items: [
            { id: 'ae-1', title: 'Christmas Celebration', body: 'Perayaan Natal bersama keluarga besar Astra.', image: '', link: '' },
            { id: 'ae-2', title: 'Worship Night', body: 'Malam pujian dan penyembahan.', image: '', link: '' },
            { id: 'ae-3', title: 'Retreat', body: 'Waktu khusus bertumbuh bersama.', image: '', link: '' },
          ],
        },
        {
          id: 'about-cta', type: 'event_cta', visible: true,
          title: 'NATAL PKAG 2026', body: 'Be our part of next-best moment to worship-praise-and service together for the Glory of God!',
          button: 'BOOK YOUR SEAT!', event_id: '', button_target: 'register',
        },
      ],
    },

    help: {
      sections: [
        { id: 'help-hero', type: 'hero', visible: true, kicker: 'Need help?', title: 'HELP & SUPPORT', subtitle: '', align: 'left' },
        {
          id: 'help-faq', type: 'faq', visible: true, title: 'FAQs',
          items: [
            { id: 'f-1', q: 'Bagaimana cara mendaftar?', a: 'Pilih event di halaman Upcoming Event, klik BOOK YOUR SEAT!, lalu isi data diri.' },
            { id: 'f-2', q: 'Di mana saya mendapatkan tiket?', a: 'QR tiket dikirim ke email Anda setelah pendaftaran berhasil, dan bisa dibuka lagi dari halaman tiket.' },
            { id: 'f-3', q: 'Bagaimana saat hari acara?', a: 'Tunjukkan QR tiket kepada usher untuk dipindai saat registrasi ulang.' },
          ],
        },
        {
          id: 'help-contact', type: 'contact', visible: true, title: 'CONTACT US',
          email: '', phone: '', whatsapp: '', address: '', maps_url: '', instagram: '',
        },
      ],
    },

    gallery: {
      sections: [
        { id: 'gallery-hero', type: 'hero', visible: true, kicker: 'Moments at PKAG', title: 'GALLERY', subtitle: '', align: 'left' },
      ],
    },
  },

  booking: {
    kicker: '({event})',
    title: 'BOOK YOUR SEAT!',
    subtitle: 'Be our part of next-best moment to worship-praise-and service together for the Glory of God!',
    info_title: 'Ticket Booking Information',
    info: 'QR akan dikirimkan ke email, lalu tunjukkan saat hari H untuk di-scan.',
    submit: 'SUBMIT BOOKING',
    // Centang wajib sebelum submit (link opsional, mis. ke halaman kebijakan privasi)
    consents: [
      { id: 'consent-flow', label: 'Understood the ticket flow', link: '/help', visible: true },
      { id: 'consent-privacy', label: 'Privacy Policy', link: '', visible: true },
    ],
    // Per event (kunci = id event): media_url, dress_code, info
    events: {},
  },
};

// Jenis section yang dapat dipakai di halaman mana pun.
export const SECTION_TYPES = {
  hero: 'Judul Halaman',
  upcoming: 'Upcoming Event (carousel)',
  highlights: 'Countdown & Tema',
  text: 'Teks + Gambar',
  cards: 'Kartu',
  event_cta: 'Ajakan Daftar Event',
  faq: 'FAQ',
  contact: 'Kontak',
  gallery: 'Galeri (pratinjau)',
  events: 'Daftar Event',
};

export const PAGE_LABELS = {
  home: 'Beranda (Upcoming Event)',
  about: 'Get to Know PKAG',
  help: 'Help & Support',
  gallery: 'Galeri',
};
