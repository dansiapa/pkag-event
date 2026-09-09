import express from 'express';
import cors from 'cors';

const app = express();

// Health check - minimal, no dependencies
app.get('/health', (req, res) => {
  res.json({ 
    status: 'ok', 
    timestamp: new Date().toISOString(),
    node: process.version,
    env: process.env.NODE_ENV || 'unknown',
    hasJwtSecret: !!process.env.JWT_SECRET,
    hasTursoUrl: !!process.env.TURSO_DATABASE_URL,
    hasTursoToken: !!process.env.TURSO_AUTH_TOKEN
  });
});

// Lazy load the full app only when needed
let fullAppLoaded = false;
let fullApp = null;

const loadFullApp = async () => {
  if (fullAppLoaded) return;
  
  try {
    const helmet = (await import('helmet')).default;
    const cookieParser = (await import('cookie-parser')).default;
    const config = (await import('./config.js')).default;
    const { initDatabase } = await import('./database/db.js');
    const { sanitizeAll } = await import('./middleware/validator.js');
    
    // Routes
    const authRoutes = (await import('./routes/auth.js')).default;
    const eventsRoutes = (await import('./routes/events.js')).default;
    const eventsAdminRoutes = (await import('./routes/eventsAdmin.js')).default;
    const galleryRoutes = (await import('./routes/gallery.js')).default;
    const registrationsRoutes = (await import('./routes/registrations.js')).default;
    const checkinRoutes = (await import('./routes/checkin.js')).default;
    const settingsRoutes = (await import('./routes/settings.js')).default;
    const usersRoutes = (await import('./routes/users.js')).default;

    // Security middleware
    app.use(helmet({
      crossOriginResourcePolicy: { policy: "cross-origin" },
      contentSecurityPolicy: false
    }));

    // CORS
    app.use(cors({
      origin: true,
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization']
    }));

    // Body parsing
    app.use(express.json({ limit: '1mb' }));
    app.use(express.urlencoded({ extended: true, limit: '1mb' }));

    // Cookie parser
    app.use(cookieParser(config.cookieSecret));

    // Global input sanitization
    app.use(sanitizeAll);

    // Initialize database
    await initDatabase();

    // API Routes
    app.use('/api/auth', authRoutes);
    app.use('/api/events', eventsRoutes);
    app.use('/api/events', eventsAdminRoutes);
    app.use('/api/gallery', galleryRoutes);
    app.use('/api/registrations', registrationsRoutes);
    app.use('/api/checkin', checkinRoutes);
    app.use('/api/settings', settingsRoutes);
    app.use('/api/users', usersRoutes);

    fullAppLoaded = true;
    console.log('✅ Full app loaded');
  } catch (err) {
    console.error('Failed to load full app:', err);
    throw err;
  }
};

// API routes - lazy load full app
app.use('/api', async (req, res, next) => {
  try {
    await loadFullApp();
    next();
  } catch (err) {
    res.status(500).json({ 
      success: false, 
      message: 'Failed to initialize app',
      error: err.message 
    });
  }
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({ success: false, message: 'Endpoint not found' });
});

// Error handler
app.use((err, req, res, next) => {
  console.error('Error:', err);
  res.status(500).json({
    success: false,
    message: 'Server error',
    error: err.message
  });
});

export default app;
