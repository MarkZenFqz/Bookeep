const { test } = require("node:test");
const assert = require("node:assert/strict");
const ledger = require("../cloudfunctions/bookkeeping/ledger");

test("the first cloud save creates an entry and retrying the same batch preserves it", async () => {
  const documents = new Map();
  let writes = 0;
  const cloud = {
    database({ throwOnNotFound = true } = {}) {
      const collection = {
        doc(id) {
          return {
            async get() {
              if (!documents.has(id) && throwOnNotFound) throw new Error("document does not exist");
              return { data: documents.get(id) || null };
            },
            async set({ data }) { documents.set(id, data); writes++; },
          };
        },
      };
      return {
        collection: () => collection,
        runTransaction: callback => callback({ collection: () => collection }),
      };
    },
  };
  const fuel = { amountCent: 20000, type: "expense", category: "交通", description: "加油", date: "2025-01-01" };
  const event = { action: "addEntries", source: "voice", batchId: "batch-1", entries: [fuel] };
  await ledger(cloud, "owner-1", event);
  await ledger(cloud, "owner-1", event);
  assert.equal(writes, 1);
  const [saved] = documents.values();
  assert.equal(saved.amountCent, 20000);
  assert.equal(saved.source, "voice");
  assert.equal(saved.owner, "owner-1");
});
