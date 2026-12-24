// Image picking through <input type="file">. Output is always a resized JPEG: a photo
// message is stored encrypted inside a 1 MiB Firestore document.
export const MediaTypeOptions = { Images: 'Images', Videos: 'Videos', All: 'All' };

const MAX_BYTES = 380 * 1024;
const granted = async () => ({ granted: true, status: 'granted', canAskAgain: true });

export const requestMediaLibraryPermissionsAsync = granted;
export const requestCameraPermissionsAsync = granted;

function chooseFile(useCamera) {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    if (useCamera) input.capture = 'environment';
    input.style.display = 'none';
    document.body.appendChild(input);
    const done = (file) => {
      input.remove();
      resolve(file || null);
    };
    input.addEventListener('change', () => done(input.files?.[0]));
    input.addEventListener('cancel', () => done(null));
    input.click();
  });
}

async function toJpeg(file, { aspect } = {}) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    let sw = img.naturalWidth;
    let sh = img.naturalHeight;
    const square = Array.isArray(aspect);
    if (square) {
      const ratio = aspect[0] / aspect[1];
      if (sw / sh > ratio) sw = Math.round(sh * ratio);
      else sh = Math.round(sw / ratio);
    }
    const sx = Math.round((img.naturalWidth - sw) / 2);
    const sy = Math.round((img.naturalHeight - sh) / 2);
    let edge = square ? 400 : 1280;
    for (let quality = 0.75; ; quality -= 0.12) {
      const scale = Math.min(1, edge / Math.max(sw, sh));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(sw * scale));
      canvas.height = Math.max(1, Math.round(sh * scale));
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
      const uri = canvas.toDataURL('image/jpeg', quality);
      const base64 = uri.split(',')[1];
      if (base64.length * 0.75 <= MAX_BYTES || quality < 0.3) {
        return { uri, base64, width: canvas.width, height: canvas.height, mimeType: 'image/jpeg' };
      }
      edge = Math.round(edge * 0.85);
    }
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function pick(options, useCamera) {
  const file = await chooseFile(useCamera);
  if (!file) return { canceled: true, assets: null };
  return { canceled: false, assets: [await toJpeg(file, options)] };
}

export const launchImageLibraryAsync = (options) => pick(options, false);
export const launchCameraAsync = (options) => pick(options, true);

/** Desktop pages: a photo that was pasted, dropped or taken with the webcam. */
export const imageFromFile = (file, options) => toJpeg(file, options);
