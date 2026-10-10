import jwt from 'jsonwebtoken';
import config from '../config.js';
import { isSessionActive, touchSession, hashToken, getSession } from '../utils/sessions.js';

// Token blacklist (untuk logout) - in production gunakan Redis
const tokenBlacklist = new Set();

// Role hierarchy: admin > officer > usher
const ROLES = {
  admin: 3,
  officer: 2,
  usher: 1
};

// Verify JWT Token Middleware
export async function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  // Support token from header OR query string (for file downloads)
  const token = (authHeader && authHeader.split(' ')[1]) || req.query.token;
  
  if (!token) {
    return res.status(401).json({ 
      success: false, 
      message: 'Access token required' 
    });
  }
  
  // Check blacklist
  if (tokenBlacklist.has(token)) {
    return res.status(401).json({ 
      success: false, 
      message: 'Token has been revoked' 
    });
  }
  
  try {
    const decoded = jwt.verify(token, config.jwtSecret, {
      algorithms: ['HS256'], // Strict algorithm
      complete: true
    });
    
    // Validate token structure
    if (!decoded.payload.id || !decoded.payload.role) {
      throw new Error('Invalid token structure');
    }
    
    // Kontrol multi-login: sesi harus masih terdaftar (dihapus bila user
    // dinonaktifkan multi-login-nya atau dikeluarkan admin).
    // Token lama tanpa sid (dibuat sebelum fitur ini) tetap dihormati.
    if (decoded.payload.sid) {
      const active = await isSessionActive(decoded.payload.sid);
      if (!active) {
        return res.status(401).json({
          success: false,
          message: 'Sesi berakhir (tidak ada aktivitas atau sudah login di perangkat lain). Silakan login kembali.',
          code: 'SESSION_REVOKED'
        });
      }
      // Aktivitas terdeteksi -> perbarui timer idle (auto-logout 5 menit)
      // Jangan await agar tidak menambah latensi request.
      touchSession(decoded.payload.sid);
    }
    
    req.user = decoded.payload;
    req.token = token;
    next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({ 
        success: false, 
        message: 'Token expired',
        code: 'TOKEN_EXPIRED'
      });
    }
    return res.status(403).json({ 
      success: false, 
      message: 'Invalid token' 
    });
  }
}

// Check if user is Admin (full access)
export function requireAdmin(req, res, next) {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ 
      success: false, 
      message: 'Admin access required' 
    });
  }
  next();
}

// Check if user is Admin or Officer (view access)
export function requireOfficer(req, res, next) {
  if (!['admin', 'officer'].includes(req.user.role)) {
    return res.status(403).json({ 
      success: false, 
      message: 'Officer or Admin access required' 
    });
  }
  next();
}

// Check if user is Admin, Officer, or Usher (scanner access)
export function requireUsher(req, res, next) {
  if (!['admin', 'officer', 'usher'].includes(req.user.role)) {
    return res.status(403).json({ 
      success: false, 
      message: 'Access denied' 
    });
  }
  next();
}

// Helper to check if user can edit (admin only)
export function canEdit(role) {
  return role === 'admin';
}

// Helper to check role level
export function hasMinRole(userRole, requiredRole) {
  return (ROLES[userRole] || 0) >= (ROLES[requiredRole] || 0);
}

// Generate JWT Token with secure options
export function generateToken(user, sessionId = null) {
  const payload = { 
    id: user.id, 
    username: user.username, 
    role: user.role,
    fullName: user.full_name,
    iat: Math.floor(Date.now() / 1000)
  };
  if (sessionId) payload.sid = sessionId;
  
  return jwt.sign(payload, config.jwtSecret, {
    algorithm: 'HS256',
    expiresIn: config.jwtExpiresIn,
    notBefore: 0
  });
}

// Generate Refresh Token
export function generateRefreshToken(user, sessionId = null) {
  const payload = { 
    id: user.id, 
    type: 'refresh',
    iat: Math.floor(Date.now() / 1000)
  };
  if (sessionId) payload.sid = sessionId;
  
  return jwt.sign(payload, config.jwtSecret, {
    algorithm: 'HS256',
    expiresIn: config.jwtRefreshExpiresIn
  });
}

// Blacklist token (for logout)
export function revokeToken(token) {
  tokenBlacklist.add(token);
  
  // Auto-cleanup expired tokens every hour (memory management)
  setTimeout(() => {
    tokenBlacklist.delete(token);
  }, 24 * 60 * 60 * 1000); // Remove after 24h
}

// Verify refresh token
export function verifyRefreshToken(token) {
  try {
    const decoded = jwt.verify(token, config.jwtSecret, {
      algorithms: ['HS256']
    });
    
    if (decoded.type !== 'refresh') {
      throw new Error('Invalid token type');
    }
    
    return decoded;
  } catch (err) {
    return null;
  }
}
