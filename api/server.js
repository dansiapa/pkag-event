// Entry point untuk development lokal.
// Jalankan dari folder api/:  npm start   atau   node --env-file=.env server.js
// (Di Vercel, entry-nya tetap index.js lewat vercel.json — file ini tidak dipakai.)
import app from './index.js';
import config from './config.js';

app.listen(config.port, () => {
  console.log(`✅ PKAG Event API berjalan di http://localhost:${config.port}`);
});
