// Detects the real audio container from its first bytes. Browser recordings can be
// MP4, WebM or Ogg, while the mobile code assumes M4A.
const FORMATS = {
  wav: { mimeType: 'audio/wav', filename: 'voice.wav' },
  webm: { mimeType: 'audio/webm', filename: 'voice.webm' },
  ogg: { mimeType: 'audio/ogg', filename: 'voice.ogg' },
  mp3: { mimeType: 'audio/mpeg', filename: 'voice.mp3' },
  mp4: { mimeType: 'audio/mp4', filename: 'voice.m4a' },
};

export function detectAudioFormat(bytes) {
  if (!bytes || bytes.length < 4) return null;
  const ascii = (from, to) => String.fromCharCode(...bytes.slice(from, to));
  if (ascii(0, 4) === 'RIFF') return FORMATS.wav;
  if (ascii(0, 4) === 'OggS') return FORMATS.ogg;
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return FORMATS.webm;
  if (bytes.length >= 8 && ascii(4, 8) === 'ftyp') return FORMATS.mp4;
  if (ascii(0, 3) === 'ID3' || (bytes[0] === 0xff && (bytes[1] & 0xe6) === 0xe2)) return FORMATS.mp3;
  return null;
}

export function detectBase64Audio(base64) {
  const clean = String(base64 || '').replace(/^data:[^,]*,/, '').slice(0, 24);
  try {
    const bin = atob(clean.slice(0, clean.length - (clean.length % 4)));
    return detectAudioFormat(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
  } catch (_) {
    return null;
  }
}
