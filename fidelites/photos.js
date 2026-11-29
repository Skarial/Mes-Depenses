const maxPhotoSize = 20 * 1024 * 1024;
const backupFormat = 'mes-fidelites';
const idPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export async function validatePhoto(file) {
  if (file.size > maxPhotoSize) throw new Error('Choisis une photo de 20 Mo maximum.');

  const bytes = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const header = String.fromCharCode(...bytes);
  let type;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) type = 'image/jpeg';
  else if (header.startsWith('\x89PNG\r\n\x1a\n')) type = 'image/png';
  else if (header.startsWith('RIFF') && header.slice(8, 12) === 'WEBP') type = 'image/webp';
  else if (header.startsWith('GIF87a') || header.startsWith('GIF89a')) type = 'image/gif';
  else if (header.slice(4, 12) === 'ftypavif') type = 'image/avif';
  else throw new Error('Choisis une photo JPG, PNG, WebP, GIF ou AVIF.');

  const photo = file.slice(0, file.size, type);
  const url = URL.createObjectURL(photo);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
  } catch {
    throw new Error('Cette photo est illisible ou son format est incompatible avec ce navigateur.');
  } finally {
    URL.revokeObjectURL(url);
  }
  return photo;
}

function readDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export async function makeBackup(cards) {
  const entries = [];
  for (const { id, name, photo } of cards) {
    entries.push({ id, name, photo: await readDataUrl(photo) });
  }
  return new Blob([JSON.stringify({ format: backupFormat, version: 1, cards: entries })], { type: 'application/json' });
}

function photoFromDataUrl(value) {
  if (typeof value !== 'string') throw new Error();
  const separator = value.indexOf(',');
  const mime = /^data:(image\/(?:jpeg|png|webp|gif|avif));base64$/.exec(value.slice(0, separator));
  if (separator < 0 || !mime || value.length - separator - 1 > Math.ceil(maxPhotoSize / 3) * 4) throw new Error();

  const binary = atob(value.slice(separator + 1));
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  return new Blob([bytes], { type: mime[1] });
}

export async function readBackup(file) {
  try {
    const data = JSON.parse(await file.text());
    if (data?.format !== backupFormat || data.version !== 1 || !Array.isArray(data.cards)) throw new Error();

    const cards = [];
    const ids = new Set();
    for (const entry of data.cards) {
      const { id, name, photo } = entry;
      if (typeof id !== 'string' || !idPattern.test(id) || ids.has(id)) throw new Error();
      if (typeof name !== 'string' || !name.trim() || name.length > 80) throw new Error();
      ids.add(id);
      cards.push({ id, name: name.trim(), photo: await validatePhoto(photoFromDataUrl(photo)) });
    }
    return cards;
  } catch {
    throw new Error('Ce fichier est illisible ou incompatible avec Mes Fidélités.');
  }
}
