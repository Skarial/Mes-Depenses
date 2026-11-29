import { openCards, listCards, saveCard, deleteCard, restoreCards } from './storage.js';
import { validatePhoto, makeBackup, readBackup } from './photos.js';

const $ = (id) => document.getElementById('fidelites-' + id);
const editor = $('editor');
const viewer = $('viewer');
const deletion = $('deletion');
const backup = $('backup');
const form = $('card-form');
const nameInput = $('store-name');
const preview = $('photo-preview');
const gallery = $('gallery-file');
const camera = $('camera-file');
const viewerImage = $('viewer-image');
const viewerContent = $('viewer-content');
const collator = new Intl.Collator('fr', { sensitivity: 'base', numeric: true });

let db;
let editingCard;
let viewingCard;
let newPhoto;
let photoSelection = 0;
let previewUrl;
let viewerUrl;
let tileUrls = [];
let toastTimer;
let busyEditor = false;
let busyDeletion = false;
let busyBackup = false;

function showMessage(element, text = '', error = false) {
  element.textContent = text;
  element.hidden = !text;
  element.classList.toggle('error', error);
}

function notify(text) {
  const toast = $('toast');
  clearTimeout(toastTimer);
  showMessage(toast, text);
  toastTimer = setTimeout(() => showMessage(toast), 4800);
}

function refreshCardsAfterChange(text) {
  return renderCards().then(
    () => notify(text),
    () => notify(`${text} Recharge la page pour actualiser la liste.`),
  );
}

async function renderCards() {
  const cards = await listCards(db);
  cards.sort((a, b) => collator.compare(a.name, b.name));
  const items = document.createDocumentFragment();
  const newUrls = [];
  for (const card of cards) {
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'card-tile';
    const photo = document.createElement('img');
    photo.alt = '';
    photo.loading = 'lazy';
    photo.src = URL.createObjectURL(card.photo);
    newUrls.push(photo.src);
    const name = document.createElement('span');
    name.textContent = card.name;
    const arrow = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    arrow.setAttribute('aria-hidden', 'true');
    const symbol = document.createElementNS(arrow.namespaceURI, 'use');
    symbol.setAttribute('href', '#fidelites-chevron-icon');
    arrow.append(symbol);
    button.append(photo, name, arrow);
    button.addEventListener('click', () => openViewer(card));
    item.append(button);
    items.append(item);
  }

  $('card-list').replaceChildren(items);
  for (const url of tileUrls) URL.revokeObjectURL(url);
  tileUrls = newUrls;
  $('card-count').textContent = `${cards.length} carte${cards.length > 1 ? 's' : ''}`;
  $('empty-state').hidden = cards.length > 0;
  $('card-list').hidden = cards.length === 0;
  $('export-backup').disabled = cards.length === 0 || busyBackup;
}

function setPreview(photo) {
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = photo ? URL.createObjectURL(photo) : undefined;
  preview.hidden = !previewUrl;
  if (previewUrl) preview.src = previewUrl;
  else preview.removeAttribute('src');
}

function openEditor(card) {
  editingCard = card;
  newPhoto = undefined;
  photoSelection++;
  form.reset();
  $('editor-title').textContent = card ? 'Modifier la carte' : 'Ajouter une carte';
  nameInput.value = card?.name || '';
  setPreview(card?.photo);
  showMessage($('editor-error'));
  editor.showModal();
}

function openViewer(card) {
  viewingCard = card;
  if (viewerUrl) URL.revokeObjectURL(viewerUrl);
  viewerUrl = URL.createObjectURL(card.photo);
  $('viewer-title').textContent = card.name;
  viewerImage.src = viewerUrl;
  viewerImage.alt = `Carte de fidélité ${card.name}`;
  viewer.showModal();
}

async function leaveFullscreen() {
  if (document.fullscreenElement === viewerContent) await document.exitFullscreen().catch(() => {});
}

function setEditorBusy(busy) {
  busyEditor = busy;
  for (const button of form.querySelectorAll('button')) button.disabled = busy;
  nameInput.disabled = busy;
}

async function selectPhoto(input) {
  const [file] = input.files;
  input.value = '';
  if (!file) return;
  const selection = ++photoSelection;
  $('save-card').disabled = true;
  showMessage($('editor-error'));
  try {
    const photo = await validatePhoto(file);
    if (selection === photoSelection) {
      newPhoto = photo;
      setPreview(photo);
    }
  } catch (error) {
    if (selection === photoSelection) showMessage($('editor-error'), error.message, true);
  } finally {
    if (selection === photoSelection) $('save-card').disabled = false;
  }
}

$('add-card').addEventListener('click', () => openEditor());
$('choose-photo').addEventListener('click', () => gallery.click());
$('take-photo').addEventListener('click', () => camera.click());
gallery.addEventListener('change', () => selectPhoto(gallery));
camera.addEventListener('change', () => selectPhoto(camera));

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if ($('save-card').disabled) return;
  const name = nameInput.value.trim();
  if (!name || !(newPhoto || editingCard?.photo)) {
    showMessage($('editor-error'), !name ? 'Indique le nom de l’enseigne.' : 'Ajoute une photo de la carte.', true);
    if (!name) nameInput.focus();
    return;
  }

  setEditorBusy(true);
  const isNew = !editingCard;
  try {
    const saved = await saveCard(db, { id: editingCard?.id || crypto.randomUUID(), name, photo: newPhoto }, isNew);
    editor.close();
    await refreshCardsAfterChange(saved ? (isNew ? 'Carte ajoutée.' : 'Carte modifiée.') : 'Cette carte a déjà été supprimée.');
  } catch {
    showMessage($('editor-error'), 'Impossible d’enregistrer la carte. Vérifie l’espace disponible sur cet appareil.', true);
  } finally {
    setEditorBusy(false);
  }
});

editor.addEventListener('close', () => {
  if (editor.open) return;
  photoSelection++;
  $('save-card').disabled = false;
  setPreview();
  editingCard = undefined;
  newPhoto = undefined;
});

viewer.addEventListener('close', () => {
  if (viewer.open) return;
  void leaveFullscreen();
  URL.revokeObjectURL(viewerUrl);
  viewerUrl = undefined;
  viewerImage.removeAttribute('src');
  viewingCard = undefined;
});

const fullscreenButton = $('fullscreen');
fullscreenButton.hidden = !document.fullscreenEnabled;
fullscreenButton.addEventListener('click', async () => {
  if (document.fullscreenElement) await leaveFullscreen();
  else await viewerContent.requestFullscreen().catch(() => {});
});
document.addEventListener('fullscreenchange', () => {
  fullscreenButton.setAttribute('aria-label', document.fullscreenElement ? 'Quitter le plein écran' : 'Activer le plein écran');
});

$('edit-card').addEventListener('click', async () => {
  await leaveFullscreen();
  const card = viewingCard;
  if (!card || !viewer.open) return;
  viewer.close();
  openEditor(card);
});

$('delete-open').addEventListener('click', async () => {
  await leaveFullscreen();
  if (!viewingCard || !viewer.open || deletion.open) return;
  $('delete-description').textContent = viewingCard.name;
  showMessage($('delete-error'));
  deletion.showModal();
});

$('delete-card').addEventListener('click', async () => {
  if (busyDeletion) return;
  busyDeletion = true;
  for (const button of deletion.querySelectorAll('button')) button.disabled = true;
  try {
    await deleteCard(db, viewingCard.id);
    deletion.close();
    viewer.close();
    await refreshCardsAfterChange('Carte supprimée.');
  } catch {
    showMessage($('delete-error'), 'Impossible de supprimer la carte.', true);
  } finally {
    busyDeletion = false;
    for (const button of deletion.querySelectorAll('button')) button.disabled = false;
  }
});

for (const [dialog, isBusy] of [[editor, () => busyEditor], [viewer, () => false], [deletion, () => busyDeletion], [backup, () => busyBackup]]) {
  dialog.addEventListener('cancel', (event) => { if (isBusy()) event.preventDefault(); });
  for (const button of dialog.querySelectorAll('[data-close]')) {
    button.addEventListener('click', () => { if (!isBusy()) dialog.close(); });
  }
}

function setBackupBusy(busy) {
  busyBackup = busy;
  $('import-backup').disabled = busy;
  $('export-backup').disabled = busy || $('card-list').hidden;
  backup.querySelector('[data-close]').disabled = busy;
}

$('backup-open').addEventListener('click', () => {
  showMessage($('backup-message'));
  backup.showModal();
});
$('import-backup').addEventListener('click', () => $('backup-file').click());
$('export-backup').addEventListener('click', async () => {
  setBackupBusy(true);
  showMessage($('backup-message'), 'Préparation du fichier…');
  try {
    const blob = await makeBackup(await listCards(db));
    const url = URL.createObjectURL(blob);
    const file = document.createElement('a');
    file.href = url;
    const date = new Intl.DateTimeFormat('sv-SE').format(new Date());
    file.download = `mes-fidelites-${date}.json`;
    backup.append(file);
    file.click();
    file.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    showMessage($('backup-message'), 'Téléchargement lancé.');
  } catch {
    showMessage($('backup-message'), 'Impossible de créer la sauvegarde.', true);
  } finally {
    setBackupBusy(false);
  }
});

$('backup-file').addEventListener('change', async (event) => {
  const [file] = event.target.files;
  event.target.value = '';
  if (!file) return;
  setBackupBusy(true);
  showMessage($('backup-message'), 'Lecture de la sauvegarde…');
  try {
    const cards = await readBackup(file);
    const count = await restoreCards(db, cards);
    const text = count === 1 ? '1 carte restaurée.' : `${count} cartes restaurées.`;
    await renderCards().then(
      () => showMessage($('backup-message'), text),
      () => showMessage($('backup-message'), `${text} Recharge la page pour actualiser la liste.`),
    );
  } catch (error) {
    const text = error.name === 'Error' ? error.message : 'Impossible de restaurer les cartes sur cet appareil.';
    showMessage($('backup-message'), text, true);
  } finally {
    setBackupBusy(false);
  }
});

try {
  db = await openCards();
  await renderCards();
  $('add-card').disabled = false;
  $('backup-open').disabled = false;
} catch {
  $('card-count').textContent = 'Stockage indisponible';
  $('storage-error').hidden = false;
}
