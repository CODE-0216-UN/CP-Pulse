import { isDeepStrictEqual } from 'node:util';
import { firestoreDb } from '../src/server/firebaseAdmin';
import { MongoDocumentStore, storageData } from '../src/server/mongoDocumentStore';

const args = process.argv.slice(2);
const mode = args[0] || '--inventory';
const uri = process.env.MONGODB_URI;
const database = process.env.MONGODB_DATABASE;
if (args.length > 1 || !['--inventory', '--copy', '--verify'].includes(mode)) {
  throw new Error('Choose --inventory, --copy, or --verify');
}
if (mode !== '--inventory' && (!uri || !database)) {
  throw new Error('MONGODB_URI and MONGODB_DATABASE are required');
}
const mongo = mode === '--inventory' ? null : new MongoDocumentStore(uri!, database!);

const counts = new Map<string, number>();
let total = 0;
let unsupported = 0;
let different = 0;

async function visitCollection(collection: FirebaseFirestore.CollectionReference, parents: string[] = []) {
  const collectionPath = [...parents, collection.id].join('/');
  const group = collectionPath.split('/').map((part, index) => index % 2 === 0 ? part : '*').join('/');
  const targetCollection = mongoCollection(collectionPath);

  // listDocuments also finds missing parent documents that still own subcollections.
  for (const sourceRef of await collection.listDocuments()) {
    const snapshot = await sourceRef.get();
    if (snapshot.exists) {
      total += 1;
      counts.set(group, (counts.get(group) ?? 0) + 1);
      let data: ReturnType<typeof storageData> | undefined;
      try {
        data = storageData(snapshot.data()!);
      } catch {
        unsupported += 1;
      }
      if (data && targetCollection) {
        const target = targetCollection.doc(sourceRef.id);
        if (mode === '--copy') await target.set(data);
        if (mode === '--verify' && !isDeepStrictEqual((await target.get()).data(), data)) different += 1;
      }
    }
    for (const child of await sourceRef.listCollections()) {
      await visitCollection(child, [...parents, collection.id, sourceRef.id]);
    }
  }
}

function mongoCollection(path: string) {
  if (!mongo) return undefined;
  const [root, ...steps] = path.split('/');
  let collection = mongo.collection(root);
  for (let index = 0; index < steps.length; index += 2) {
    collection = collection.doc(steps[index]).collection(steps[index + 1]);
  }
  return collection;
}

try {
  if (mode === '--copy') await mongo!.prepare();
  for (const collection of await firestoreDb.listCollections()) await visitCollection(collection);
  const targetTotal = mode === '--verify' ? await mongo!.count() : undefined;
  console.log(JSON.stringify({
    mode,
    sourceDocuments: total,
    collectionCounts: Object.fromEntries(counts),
    unsupportedDocuments: unsupported,
    ...(mode === '--verify' ? { targetDocuments: targetTotal, differentDocuments: different } : {}),
  }, null, 2));
  if (unsupported || different || (targetTotal !== undefined && targetTotal !== total)) process.exitCode = 1;
} catch (error) {
  // Driver failures can include connection and document details.
  console.error('Storage migration failed:', error instanceof Error ? error.name : 'UnknownError');
  process.exitCode = 1;
} finally {
  await mongo?.close();
  await firestoreDb.terminate();
}
