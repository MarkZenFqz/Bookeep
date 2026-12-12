const crypto = require('crypto');
const { InputError, validateModelResult } = require('./domain');
const key = value => {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9-]{1,100}$/.test(value)) throw new InputError('账单标识无效');
  return value;
};
function validate(entry) {
  if (!entry || !Number.isSafeInteger(entry.amountCent) || entry.amountCent <= 0 || entry.amountCent > 9999999999) throw new InputError('账单金额无效');
  return validateModelResult(JSON.stringify({ needsClarification: false, entries: [{ ...entry, amount: (entry.amountCent / 100).toFixed(2) }] }))[0];
}
module.exports = async (cloud, openid, event) => {
  // 新账单的文档尚不存在，事务需要先读到 null，再创建记录。
  const db = cloud.database({ throwOnNotFound: false });
  const collection = db.collection('ledger_entries');
  const docId = id => crypto.createHash('sha256').update(openid + ':' + id).digest('hex');
  if (event.action === 'listEntries') {
    const entries = [];
    let offset = 0;
    while (true) {
      const { data } = await collection.where({ owner: openid }).orderBy('_id', 'asc').skip(offset).limit(100).get();
      entries.push(...data.map(({ _id, owner, ...entry }) => entry));
      if (data.length < 100) break;
      offset += data.length;
    }
    return { entries };
  }
  if (event.action === 'addEntries') {
    const batchId = key(event.batchId);
    if (!Array.isArray(event.entries) || !event.entries.length || event.entries.length > 10) throw new InputError('一次可以记录 1～10 笔账单');
    const entries = event.entries.map(validate);
    await db.runTransaction(async transaction => {
      for (let i = 0; i < entries.length; i++) {
        const id = batchId + '-' + i;
        const doc = transaction.collection('ledger_entries').doc(docId(id));
        const existing = await doc.get();
        if (!existing.data) await doc.set({ data: { ...entries[i], id, batchId, owner: openid, source: ['manual', 'voice', 'text'].includes(event.source) ? event.source : 'manual', createdAt: Date.now() } });
      }
    });
    return {};
  }
  if (event.action === 'updateEntry') {
    const id = key(event.id);
    const result = await collection.where({ _id: docId(id), owner: openid }).update({ data: validate(event.entry) });
    if (!result.stats.updated) throw new InputError('这笔账单已不存在');
  } else if (event.action === 'removeEntry') {
    await collection.where({ _id: docId(key(event.id)), owner: openid }).remove();
  } else if (event.action === 'undoBatch') {
    await collection.where({ owner: openid, batchId: key(event.batchId) }).remove();
  }
  return {};
};
