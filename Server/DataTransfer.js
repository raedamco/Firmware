import { isDeepStrictEqual } from 'node:util';
import DataHolder from './dataHolder.js';
import { emulatorDatabase, segment } from './store.js';

function pathParts(path) {
  if (typeof path !== 'string') throw new TypeError('Expected a Firestore path');
  return path.split('/').map(segment);
}

export function validatePaths(source, destination) {
  if (pathParts(source).length % 2 !== pathParts(destination).length % 2) {
    throw new Error('Use two document paths or two collection paths');
  }
  if (
    (source + '/').startsWith(destination + '/') ||
    (destination + '/').startsWith(source + '/')
  ) {
    throw new Error('Source and destination cannot overlap');
  }
}

// Small fixture trees only. Collection nodes represent paths, not data to
// insert. Copying them as documents would introduce random IDs into the tree.
export async function grabData(db, source, budget = { remaining: 500 }) {
  const parts = pathParts(source);
  const id = parts.at(-1);
  if (parts.length % 2 === 1) {
    const collection = new DataHolder(id);
    const children = await db.collection(source).listDocuments();
    for (const ref of children) collection.addSubDocument(await grabData(db, ref.path, budget));
    return collection;
  }
  if (--budget.remaining < 0) throw new Error('Limit exceeded: 500 documents');
  const ref = db.doc(source);
  const doc = await ref.get();
  if (!doc.exists) throw new Error('Missing document at ' + source);
  const node = new DataHolder(id, doc.data());
  for (const collection of await ref.listCollections()) {
    node.addSubDocument(await grabData(db, collection.path, budget));
  }
  return node;
}

function sameTree(a, b) {
  if (!isDeepStrictEqual(a.data, b.data) || a.subDoc.length !== b.subDoc.length) return false;
  return a.subDoc.every((child) => {
    const other = b.findSubDocument(child.id);
    return other && sameTree(child, other);
  });
}

export async function copyData(db, source, destination, { apply = false } = {}) {
  validatePaths(source, destination);
  const root = await grabData(db, source);
  const batch = db.batch();
  let count = 0;
  function visit(node, path) {
    if (pathParts(path).length % 2 === 0) {
      batch.create(db.doc(path), node.data);
      count++;
    }
    for (const child of node.subDoc) visit(child, path + '/' + child.id);
  }
  visit(root, destination);
  if (!count) throw new Error('Nothing to copy');
  if (!apply) return { count, applied: false };

  if (
    pathParts(destination).length % 2 === 1 &&
    (await db.collection(destination).listDocuments()).length
  ) {
    throw new Error('Destination collection must be empty');
  }
  await batch.commit();
  if (!sameTree(root, await grabData(db, destination))) {
    throw new Error('Destination verification failed');
  }
  return { count, applied: true };
}

if (import.meta.main) {
  const [source, destination, mode] = process.argv.slice(2);
  if (!source || !destination || (mode && mode !== '--apply')) {
    console.error('Usage: npm run transfer -- <source> <destination> [--apply]');
    process.exitCode = 1;
  } else {
    const db = await emulatorDatabase();
    try {
      console.log(await copyData(db, source, destination, { apply: mode === '--apply' }));
    } finally {
      await db.terminate();
    }
  }
}
