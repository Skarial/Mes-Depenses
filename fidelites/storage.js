const storeName = 'cards';

export function openCards() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('mes-fidelites', 1);
    request.onupgradeneeded = () => request.result.createObjectStore(storeName, { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function transact(db, mode, operation) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    let result;
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(tx.error || new Error('Transaction annulée.'));
    operation(tx.objectStore(storeName), (value) => { result = value; });
  });
}

export function listCards(db) {
  return transact(db, 'readonly', (store, setResult) => {
    const request = store.getAll();
    request.onsuccess = () => setResult(request.result);
  });
}

export function saveCard(db, card, isNew) {
  return transact(db, 'readwrite', (store, setResult) => {
    if (isNew) {
      store.add(card);
      setResult(true);
      return;
    }

    const request = store.get(card.id);
    request.onsuccess = () => {
      if (request.result) {
        store.put({ ...request.result, name: card.name, photo: card.photo || request.result.photo });
      }
      setResult(Boolean(request.result));
    };
  });
}

export function deleteCard(db, id) {
  return transact(db, 'readwrite', (store) => store.delete(id));
}

export function restoreCards(db, cards) {
  return transact(db, 'readwrite', (store, setResult) => {
    const request = store.getAllKeys();
    request.onsuccess = () => {
      const existing = new Set(request.result);
      const missing = cards.filter((card) => !existing.has(card.id));
      for (const card of missing) store.add(card);
      setResult(missing.length);
    };
  });
}
