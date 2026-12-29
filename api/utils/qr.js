import QRCode from 'qrcode';
import { randomUUID as uuidv4 } from 'crypto';
import crypto from 'crypto';

// Generate secure unique ticket code
export function generateTicketCode() {
  const randomBytes = crypto.randomBytes(6).toString('hex').toUpperCase();
  return `PKAG-${randomBytes}`;
}

// Generate QR Code as Data URL
export async function generateQRDataURL(data) {
  try {
    return await QRCode.toDataURL(data, {
      errorCorrectionLevel: 'H',
      type: 'image/png',
      width: 300,
      margin: 2,
      color: {
        dark: '#000000',
        light: '#ffffff'
      }
    });
  } catch (err) {
    console.error('QR generation error:', err);
    throw err;
  }
}

// Generate QR Code as Buffer
export async function generateQRBuffer(data) {
  try {
    return await QRCode.toBuffer(data, {
      errorCorrectionLevel: 'H',
      type: 'png',
      width: 300,
      margin: 2
    });
  } catch (err) {
    console.error('QR buffer error:', err);
    throw err;
  }
}
