import { randomBytes } from 'node:crypto';
import { MongoClient, type ClientSession, type Filter } from 'mongodb';

type Data = Record<string, any>;
type StoredDocument = { _id: string; collection: string; data: Data };
type Condition = { field: string; operator: '==' | '>=' | '<=' | 'array-contains'; value: unknown };
type Write = (session: ClientSession) => Promise<unknown>;

function isMap(value: unknown): value is Data {
  return value !== null && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype;
}

export function storageData(data: Data): Data {
  return Object.fromEntries(Object.entries(data)
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => {
      if (key.startsWith('$') || key.includes('.') || ['__proto__', 'prototype', 'constructor'].includes(key)) {
        throw new Error('Unsupported document field name');
      }
      return [key, storageValue(value)];
    }));
}

function storageValue(value: unknown): unknown {
  if (value === null || ['string', 'boolean', 'number'].includes(typeof value)) return value;
  if (value instanceof Date) return value;
  if (Array.isArray(value)) return value.map(storageValue);
  if (isMap(value)) return storageData(value);
  throw new Error('Unsupported document field type');
}

function mergeData(existing: Data, incoming: Data): Data {
  return {
    ...existing,
    ...Object.fromEntries(Object.entries(incoming).map(([field, value]) => [
      field,
      isMap(value) && Object.keys(value).length && isMap(existing[field])
        ? mergeData(existing[field], value)
        : value,
    ])),
  };
}

function segment(value: string) {
  if (!value || value.includes('/') || value.includes('\0')) throw new Error('Invalid document path');
  return value;
}

function fieldPath(path: string) {
  if (path.split('.').some(field => !/^[a-zA-Z0-9_-]+$/.test(field) || ['__proto__', 'prototype', 'constructor'].includes(field))) {
    throw new Error('Invalid document field path');
  }
  return `data.${path}`;
}

export class MongoDocumentStore {
  private client: MongoClient;
  private documents;

  constructor(uri: string, database: string) {
    this.client = new MongoClient(uri, {
      appName: 'cp-pulse',
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 10_000,
    });
    this.documents = this.client.db(database).collection<StoredDocument>('documents');
  }

  collection(name: string) {
    return new CollectionReference(this, segment(name));
  }

  batch() {
    return new WriteBatch(this);
  }

  async runTransaction<T>(operation: (transaction: Transaction) => Promise<T>): Promise<T> {
    return this.client.withSession(session => session.withTransaction(async () => {
      const transaction = new Transaction(this, session);
      const result = await operation(transaction);
      await transaction.flush(session);
      return result;
    }));
  }

  async prepare() {
    const fields = [
      'userId', 'users', 'toUserId', 'fromUserId', 'blockerId', 'blockedUserId',
      'operationId', 'manualPracticeLogIds', 'manualPracticeLogId',
      'enableDailyReminder', 'enableWeeklyGoalReminder', 'registrationStatus', 'pairDigest', 'deviceDigest',
    ];
    await this.documents.createIndexes([
      { key: { collection: 1, _id: 1 } },
      ...fields.map(field => ({ key: { collection: 1, [fieldPath(field)]: 1 } as Record<string, 1> })),
    ]);
  }

  count() {
    return this.documents.countDocuments();
  }

  close() {
    return this.client.close();
  }

  async read(path: string, session?: ClientSession) {
    return this.documents.findOne({ _id: path }, { session });
  }

  async query(collection: string, conditions: Condition[]) {
    const filters: Filter<StoredDocument>[] = [{ collection }];
    for (const { field, operator, value } of conditions) {
      const path = fieldPath(field);
      if (operator === 'array-contains') {
        filters.push({ [path]: { $type: 'array', $eq: value } });
      } else if (operator === '==') {
        filters.push({ [path]: { $eq: value, $exists: true } });
      } else {
        filters.push({ [path]: { [operator === '>=' ? '$gte' : '$lte']: value } });
      }
    }
    return this.documents.find({ $and: filters }).sort({ _id: 1 }).toArray();
  }

  async write(path: string, collection: string, data: Data, merge: boolean, session?: ClientSession) {
    const clean = storageData(data);
    if (merge && !session) {
      await this.runTransaction(async transaction => {
        transaction.set(new DocumentReference(this, path), clean, { merge: true });
      });
      return;
    }
    const existing = merge ? await this.read(path, session) : null;
    await this.documents.updateOne({ _id: path }, {
      $set: { collection, data: existing ? mergeData(existing.data, clean) : clean },
    }, { upsert: true, session });
  }

  async update(path: string, changes: Data, session?: ClientSession) {
    const fields = Object.fromEntries(Object.entries(changes)
      .filter(([, value]) => value !== undefined)
      .map(([field, value]) => [fieldPath(field), storageValue(value)]));
    const result = Object.keys(fields).length
      ? await this.documents.updateOne({ _id: path }, { $set: fields }, { session })
      : { matchedCount: Number(Boolean(await this.read(path, session))) };
    if (!result.matchedCount) throw Object.assign(new Error('Document does not exist'), { code: 5 });
  }

  async remove(path: string, session?: ClientSession) {
    await this.documents.deleteOne({ _id: path }, { session });
  }
}

class DocumentReference {
  readonly id: string;

  constructor(private store: MongoDocumentStore, readonly path: string) {
    this.id = path.slice(path.lastIndexOf('/') + 1);
  }

  collection(name: string) {
    return new CollectionReference(this.store, `${this.path}/${segment(name)}`);
  }

  async get(session?: ClientSession) {
    return new DocumentSnapshot(this, (await this.store.read(this.path, session))?.data);
  }

  set(data: Data, options?: { merge?: boolean }, session?: ClientSession) {
    const collection = this.path.slice(0, this.path.lastIndexOf('/'));
    return this.store.write(this.path, collection, data, options?.merge === true, session);
  }

  update(data: Data, session?: ClientSession) {
    return this.store.update(this.path, data, session);
  }

  delete(session?: ClientSession) {
    return this.store.remove(this.path, session);
  }
}

class DocumentSnapshot {
  readonly id: string;
  readonly exists: boolean;

  constructor(readonly ref: DocumentReference, private fields?: Data) {
    this.id = ref.id;
    this.exists = fields !== undefined;
  }

  data() {
    return this.fields;
  }
}

class Query {
  constructor(protected store: MongoDocumentStore, protected path: string, private conditions: Condition[] = []) {}

  where(field: string, operator: Condition['operator'], value: unknown) {
    if (!['==', 'array-contains', '>=', '<='].includes(operator)) throw new Error('Unsupported query operator');
    return new Query(this.store, this.path, [...this.conditions, { field, operator, value }]);
  }

  async get() {
    const rows = await this.store.query(this.path, this.conditions);
    const docs = rows.map(row => new DocumentSnapshot(new DocumentReference(this.store, row._id), row.data));
    return { docs, empty: !docs.length, size: docs.length, forEach: (visit: (doc: DocumentSnapshot) => void) => docs.forEach(visit) };
  }
}

class CollectionReference extends Query {
  doc(id = randomBytes(15).toString('base64url')) {
    return new DocumentReference(this.store, `${this.path}/${segment(id)}`);
  }
}

class WriteBatch {
  protected writes: Write[] = [];

  constructor(private store: MongoDocumentStore) {}

  set(ref: DocumentReference, data: Data, options?: { merge?: boolean }) {
    this.writes.push(session => ref.set(data, options, session));
    return this;
  }

  update(ref: DocumentReference, data: Data) {
    this.writes.push(session => ref.update(data, session));
    return this;
  }

  delete(ref: DocumentReference) {
    this.writes.push(session => ref.delete(session));
    return this;
  }

  async flush(session: ClientSession) {
    for (const write of this.writes) await write(session);
  }

  async commit() {
    await this.store.runTransaction(async transaction => {
      for (const write of this.writes) transaction.writes.push(write);
    });
  }
}

class Transaction extends WriteBatch {
  private pendingRead: Promise<unknown> = Promise.resolve();

  constructor(store: MongoDocumentStore, private session: ClientSession) {
    super(store);
  }

  get(ref: DocumentReference): Promise<DocumentSnapshot> {
    const result = this.pendingRead.then(() => ref.get(this.session));
    this.pendingRead = result;
    return result;
  }
}
