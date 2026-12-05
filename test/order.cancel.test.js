const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

process.env.NODE_ENV = 'test';

const Order = require('../src/model/Order');
const Product = require('../src/model/Products');
const {
  CUSTOMER_CANCEL_REASONS,
  ADMIN_CANCEL_REASONS,
} = require('../src/config/cancelReasons');
const { cancelOrder } = require('../src/services/OrderCancellationService');
const { transition } = require('../src/services/orderStatusService');
const { restoreCancelledOrderStock } = require('../src/services/orderRestockService');
const { restoreStock } = require('../src/services/ProductsServices');
const { reconcileCancelledOrders } = require('../src/jobs/cancelOverdueOrders');

const orderId = new mongoose.Types.ObjectId();
const productIdA = new mongoose.Types.ObjectId();
const productIdB = new mongoose.Types.ObjectId();
const userId = new mongoose.Types.ObjectId();
const adminId = new mongoose.Types.ObjectId();

const withPatches = async (patches, fn) => {
  const saved = patches.map(([target, key]) => [target, key, target[key]]);
  for (const [target, key, impl] of patches) {
    target[key] = impl;
  }

  try {
    return await fn();
  } finally {
    for (const [target, key, original] of saved) {
      target[key] = original;
    }
  }
};

const makeOrder = (overrides = {}) => ({
  _id: orderId,
  user: userId,
  code: 'ORD-20261126-000001',
  status: 'pending',
  items: [
    {
      product: productIdA,
      sku: 'SP-AO-001-M-DEN',
      qty: 2,
      unitPrice: 199000,
      lineTotal: 398000,
    },
  ],
  stockRestoredAt: null,
  stockRestoreLines: [],
  ...overrides,
});

const cancel = (overrides = {}) =>
  cancelOrder({
    orderId,
    actorRole: 'customer',
    actorId: userId,
    isOwner: true,
    note: '',
    ...overrides,
  });

const orderUpdateMock = (calls, options = {}) =>
  async (filter, update) => {
    calls.push(['orderUpdate', filter, update]);
    if (options.failAddToSetOnce && update.$addToSet) {
      options.failAddToSetOnce = false;
      throw new Error('marker down');
    }
    if (update.$set && Object.prototype.hasOwnProperty.call(update.$set, 'status')) {
      return makeOrder({ status: 'cancelled' });
    }
    if (update.$set && update.$set.stockRestoredAt) {
      return { stockRestoredAt: update.$set.stockRestoredAt };
    }
    return { ok: 1 };
  };

test('T6-2-1: owner huy pending - hoan kho roi moi gan marker', async () => {
  const calls = [];

  await withPatches(
    [
      [Order, 'findById', async () => makeOrder()],
      [Order, 'findOneAndUpdate', orderUpdateMock(calls)],
      [
        Product,
        'updateOne',
        async (filter, update) => {
          calls.push(['restore', filter, update]);
          return { modifiedCount: 1, matchedCount: 1 };
        },
      ],
    ],
    async () => {
      const result = await cancel();
      assert.equal(result.status, 'cancelled');
      assert.ok(result.stockRestoredAt instanceof Date);
    }
  );

  const cas = calls.find(
    (call) => call[0] === 'orderUpdate' && call[2].$set && call[2].$set.status === 'cancelled',
  );
  assert.deepEqual(cas[1], { _id: orderId, status: 'pending', stockRestoredAt: null });
  assert.equal(cas[2].$set.stockRestoredAt, undefined);
  assert.equal(cas[2].$set.stockRestorePending, true);
  assert.equal(cas[2].$push.statusHistory.status, 'cancelled');

  const restore = calls.find((call) => call[0] === 'restore');
  assert.equal(String(restore[1]._id), String(productIdA));
  assert.equal(restore[1].isDeleted, false);
  assert.ok(restore[1].restockMarkers.$ne);
  assert.equal(restore[2].$inc['variants.$.stock'], 2);
  assert.ok(restore[2].$addToSet.restockMarkers.length > 0);

  const lineMarker = calls.find((call) => call[0] === 'orderUpdate' && call[2].$addToSet);
  assert.ok(lineMarker[2].$addToSet.stockRestoreLines.key);
  assert.ok(lineMarker[2].$addToSet.stockRestoreLines.restoredAt instanceof Date);

  const finalMarker = calls.find(
    (call) => call[0] === 'orderUpdate' && call[2].$set && call[2].$set.stockRestoredAt,
  );
  assert.equal(finalMarker[1].stockRestoreLines.$size, 1);
  assert.equal(finalMarker[2].$unset.stockRestorePending, 1);
});

test('T6-2-1: customer khong phai owner bi tu choi, khong ghi DB', async () => {
  let casCalls = 0;

  await withPatches(
    [
      [Order, 'findById', async () => makeOrder()],
      [
        Order,
        'findOneAndUpdate',
        async () => {
          casCalls += 1;
          return null;
        },
      ],
    ],
    async () => {
      const error = await cancel({ isOwner: false }).catch((err) => err);
      assert.equal(error.statusCode, 403);
      assert.equal(error.code, 'ORDER_NOT_OWNER');
    }
  );

  assert.equal(casCalls, 0);
});

test('T6-2-1: customer khong duoc huy confirmed, admin duoc', async () => {
  await withPatches([[Order, 'findById', async () => makeOrder({ status: 'confirmed' })]], async () => {
    const error = await cancel().catch((err) => err);
    assert.equal(error.statusCode, 403);
    assert.equal(error.code, 'ORDER_FORBIDDEN_ROLE');
  });

  await withPatches(
    [
      [Order, 'findById', async () => makeOrder({ status: 'confirmed' })],
      [Order, 'findOneAndUpdate', orderUpdateMock([])],
      [Product, 'updateOne', async () => ({ modifiedCount: 1, matchedCount: 1 })],
    ],
    async () => {
      const result = await cancel({
        actorRole: 'admin',
        actorId: adminId,
        isOwner: false,
      });
      assert.equal(result.status, 'cancelled');
    }
  );
});

test('T6-2-1: trang thai terminal bi tu choi, khong hoan kho', async () => {
  let casCalls = 0;

  await withPatches(
    [
      [Order, 'findById', async () => makeOrder({ status: 'delivered' })],
      [
        Order,
        'findOneAndUpdate',
        async () => {
          casCalls += 1;
          return null;
        },
      ],
    ],
    async () => {
      const error = await cancel({ actorRole: 'admin', isOwner: false }).catch(
        (err) => err
      );
      assert.equal(error.statusCode, 409);
      assert.equal(error.code, 'ORDER_INVALID_TRANSITION');
    }
  );

  assert.equal(casCalls, 0);
});

test('T6-2-1: CAS that bai tra 409 va khong hoan kho', async () => {
  let restoreCalls = 0;

  await withPatches(
    [
      [Order, 'findById', async () => makeOrder()],
      [Order, 'findOneAndUpdate', async () => null],
      [
        Product,
        'updateOne',
        async () => {
          restoreCalls += 1;
          return { modifiedCount: 1 };
        },
      ],
    ],
    async () => {
      const error = await cancel().catch((err) => err);
      assert.equal(error.statusCode, 409);
      assert.equal(error.code, 'ORDER_STATUS_CONFLICT');
    }
  );

  assert.equal(restoreCalls, 0);
});

test('B#3: 2 dong - dong 1 thanh cong, dong 2 that bai, retry chi hoan dong 2', async () => {
  const twoLineOrder = makeOrder({
    status: 'cancelled',
    items: [
      {
        product: productIdA,
        sku: 'SP-AO-001-M-DEN',
        qty: 2,
        unitPrice: 199000,
        lineTotal: 398000,
      },
      {
        product: productIdB,
        sku: 'SP-AO-002-M-XANH',
        qty: 1,
        unitPrice: 299000,
        lineTotal: 299000,
      },
    ],
  });
  const firstLineKey = `${String(orderId)}:0:${String(productIdA)}:SP-AO-001-M-DEN:2`;

  const firstCalls = [];
  await withPatches(
    [
      [Order, 'findOneAndUpdate', orderUpdateMock(firstCalls)],
      [
        Product,
        'updateOne',
        async (filter, update) => {
          firstCalls.push(['restore', filter, update]);
          if (String(filter._id) === String(productIdB)) throw new Error('restore down');
          return { modifiedCount: 1, matchedCount: 1 };
        },
      ],
      [console, 'error', () => {}],
    ],
    async () => {
      const error = await restoreCancelledOrderStock(twoLineOrder).catch((err) => err);
      assert.equal(error.code, 'ORDER_RESTOCK_FAILED');
    }
  );
  assert.equal(firstCalls.filter((call) => call[0] === 'restore').length, 2);
  assert.ok(
    !firstCalls.some(
      (call) => call[0] === 'orderUpdate' && call[2].$set && call[2].$set.stockRestoredAt,
    )
  );

  const retryOrder = {
    ...twoLineOrder,
    stockRestoreLines: [
      {
        key: firstLineKey,
        productId: productIdA,
        variantSku: 'SP-AO-001-M-DEN',
        qty: 2,
        restoredAt: new Date(),
      },
    ],
  };
  const retryCalls = [];
  await withPatches(
    [
      [Order, 'findOneAndUpdate', orderUpdateMock(retryCalls)],
      [
        Product,
        'updateOne',
        async (filter, update) => {
          retryCalls.push(['restore', filter, update]);
          return { modifiedCount: 1, matchedCount: 1 };
        },
      ],
    ],
    async () => {
      const result = await restoreCancelledOrderStock(retryOrder);
      assert.ok(result.stockRestoredAt instanceof Date);
    }
  );

  const retryRestores = retryCalls.filter((call) => call[0] === 'restore');
  assert.equal(retryRestores.length, 1);
  assert.equal(String(retryRestores[0][1]._id), String(productIdB));
});

test('B#3: hoan kho xong nhung ghi marker that bai thi retry khong hoan lai', async () => {
  const cancelledOrder = makeOrder({ status: 'cancelled' });
  const calls = [];

  await withPatches(
    [
      [Order, 'findOneAndUpdate', orderUpdateMock(calls, { failAddToSetOnce: true })],
      [
        Product,
        'updateOne',
        async (filter, update) => {
          calls.push(['restore', filter, update]);
          return { modifiedCount: 1, matchedCount: 1 };
        },
      ],
      [console, 'error', () => {}],
    ],
    async () => {
      const error = await restoreCancelledOrderStock(cancelledOrder).catch((err) => err);
      assert.equal(error.code, 'ORDER_RESTOCK_FAILED');
    }
  );

  const retryCalls = [];
  await withPatches(
    [
      [Order, 'findOneAndUpdate', orderUpdateMock(retryCalls)],
      [
        Product,
        'updateOne',
        async (filter, update) => {
          retryCalls.push(['restore', filter, update]);
          return { modifiedCount: 0, matchedCount: 0 };
        },
      ],
      [Product, 'exists', async (filter) => {
        retryCalls.push(['exists', filter]);
        return { _id: productIdA };
      }],
    ],
    async () => {
      const result = await restoreCancelledOrderStock(cancelledOrder);
      assert.ok(result.stockRestoredAt instanceof Date);
    }
  );

  assert.equal(retryCalls.filter((call) => call[0] === 'restore').length, 1);
  const retryRestore = retryCalls.find((call) => call[0] === 'restore');
  assert.ok(retryRestore[1].restockMarkers.$ne);
  assert.ok(retryRestore[2].$addToSet.restockMarkers);
  const existsCall = retryCalls.find((call) => call[0] === 'exists');
  assert.ok(existsCall);
  assert.equal(existsCall[1].restockMarkers, retryRestore[1].restockMarkers.$ne);
});

test('B#3: reconciliation bo qua don cu da co stockRestoredAt', async () => {
  const oldOrder = makeOrder({
    status: 'cancelled',
    stockRestoredAt: new Date(),
  });
  let restoreCalls = 0;

  await withPatches(
    [
      [
        Order,
        'find',
        () => ({
          limit: async (size) => {
            assert.equal(size, 50);
            return [oldOrder];
          },
        }),
      ],
      [
        Product,
        'updateOne',
        async () => {
          restoreCalls += 1;
          return { modifiedCount: 1 };
        },
      ],
    ],
    async () => {
      const summary = await reconcileCancelledOrders();
      assert.equal(summary.found, 1);
      assert.equal(summary.skipped, 1);
      assert.equal(summary.restored, 0);
    }
  );

  assert.equal(restoreCalls, 0);
});

test('B#3: reconciliation lay toi da 50 don cancelled chua co marker', async () => {
  let capturedFilter = null;
  const pendingMarkerOrder = makeOrder({ status: 'cancelled' });

  await withPatches(
    [
      [
        Order,
        'find',
        (filter) => {
          capturedFilter = filter;
          return {
            limit: async (size) => {
              assert.equal(size, 50);
              return [pendingMarkerOrder];
            },
          };
        },
      ],
      [Order, 'findOneAndUpdate', orderUpdateMock([])],
      [Product, 'updateOne', async () => ({ modifiedCount: 1, matchedCount: 1 })],
    ],
    async () => {
      const summary = await reconcileCancelledOrders();
      assert.equal(summary.restored, 1);
    }
  );

  assert.equal(capturedFilter.status, 'cancelled');
  assert.deepEqual(capturedFilter.$or, [
    { stockRestoredAt: null },
    { stockRestoredAt: { $exists: false } },
  ]);
});

test('B#3: don cancelled khong co item van duoc danh dau hoan kho', async () => {
  const emptyOrder = makeOrder({ status: 'cancelled', items: [] });
  const calls = [];

  await withPatches(
    [[Order, 'findOneAndUpdate', orderUpdateMock(calls)]],
    async () => {
      const result = await restoreCancelledOrderStock(emptyOrder);
      assert.ok(result.stockRestoredAt instanceof Date);
    },
  );

  const finalMarker = calls.find(
    (call) => call[0] === 'orderUpdate' && call[2].$set && call[2].$set.stockRestoredAt,
  );
  assert.ok(finalMarker);
  assert.equal(finalMarker[1].stockRestoreLines, undefined);
});

test('B#14: restoreStock bo qua dong khong hop le va san pham khong ton tai', async () => {
  let updateCalls = 0;

  await withPatches(
    [
      [
        Product,
        'updateOne',
        async () => {
          updateCalls += 1;
          return { modifiedCount: 0, matchedCount: 0 };
        },
      ],
    ],
    async () => {
      const result = await restoreStock([
        { productId: 'bad-id', variantSku: 'SKIP-M-DEN', qty: 1 },
        { productId: productIdA, variantSku: '', qty: 1 },
        { productId: productIdA, variantSku: 'SP-AO-001-M-DEN', qty: 0 },
      ]);

      assert.equal(updateCalls, 0);
      assert.deepEqual(result.skipped, [
        { reason: 'invalid_line' },
        { reason: 'invalid_line' },
        { reason: 'invalid_line' },
      ]);
    },
  );

  await withPatches(
    [
      [
        Product,
        'updateOne',
        async () => ({ modifiedCount: 0, matchedCount: 0 }),
      ],
      [Product, 'exists', async () => null],
    ],
    async () => {
      const result = await restoreStock([
        {
          restoreKey: 'line-1',
          productId: productIdA,
          variantSku: 'SP-AO-001-M-DEN',
          qty: 1,
        },
      ]);

      assert.deepEqual(result.skipped, [
        {
          productId: String(productIdA),
          variantSku: 'SP-AO-001-M-DEN',
          reason: 'unavailable',
        },
      ]);
      assert.deepEqual(result.restored, []);
    },
  );

  await withPatches(
    [
      [Product, 'updateOne', async () => ({ modifiedCount: 0, matchedCount: 0 })],
      [Product, 'exists', async () => ({ _id: productIdA })],
    ],
    async () => {
      const result = await restoreStock([
        {
          restoreKey: 'line-1',
          productId: productIdA,
          variantSku: 'SP-AO-001-M-DEN',
          qty: 1,
        },
      ]);

      assert.deepEqual(result.skipped, [{ key: 'line-1', reason: 'already_restored' }]);
      assert.deepEqual(result.restored, []);
    },
  );
});

test('B#14: unavailable khong bi danh dau da hoan va log khong lo SKU', async () => {
  const cancelledOrder = makeOrder({
    status: 'cancelled',
    items: [
      {
        product: productIdA,
        sku: 'SP-AO-001-M-DEN',
        qty: 2,
        unitPrice: 199000,
        lineTotal: 398000,
      },
    ],
  });
  const calls = [];
  const logs = [];

  await withPatches(
    [
      [Order, 'findOneAndUpdate', orderUpdateMock(calls)],
      [Product, 'updateOne', async () => ({ modifiedCount: 0, matchedCount: 0 })],
      [Product, 'exists', async () => null],
      [console, 'error', (message) => logs.push(String(message))],
    ],
    async () => {
      const error = await restoreCancelledOrderStock(cancelledOrder).catch((err) => err);
      assert.equal(error.code, 'ORDER_RESTOCK_FAILED');
    },
  );

  assert.ok(
    !calls.some(
      (call) => call[0] === 'orderUpdate' && call[2].$set && call[2].$set.stockRestoredAt,
    ),
  );
  assert.equal(logs.length, 1);
  assert.match(logs[0], /ly_do=unavailable/);
  assert.doesNotMatch(logs[0], /SP-AO-001-M-DEN/);
  assert.doesNotMatch(logs[0], new RegExp(String(productIdA)));
});

/* ------------------------------------------------------------------ */
/* T6-2-2: lý do hủy dạng mã (reasonCode)                              */
/* ------------------------------------------------------------------ */

const noteForReason = (reason) =>
  reason.code === 'other' ? 'Lý do khác đủ dài để hợp lệ' : '';

const cancelCallsOnly = (calls) =>
  calls.filter(
    (call) =>
      call[0] === 'orderUpdate' && call[2].$set && call[2].$set.cancel,
  );

test('T6-2-2: customer huy luu dung reasonCode cho tung lua chon', async () => {
  const calls = [];

  await withPatches(
    [
      [Order, 'findById', async () => makeOrder()],
      [Order, 'findOneAndUpdate', orderUpdateMock(calls)],
      [Product, 'updateOne', async () => ({ modifiedCount: 1, matchedCount: 1 })],
    ],
    async () => {
      for (const reason of CUSTOMER_CANCEL_REASONS) {
        const note = noteForReason(reason);
        const result = await cancel({ reasonCode: reason.code, note });
        assert.equal(result.status, 'cancelled');
      }
    },
  );

  const snapshots = cancelCallsOnly(calls);
  assert.equal(snapshots.length, CUSTOMER_CANCEL_REASONS.length);
  CUSTOMER_CANCEL_REASONS.forEach((reason, index) => {
    const snapshot = snapshots[index][2].$set.cancel;
    const note = noteForReason(reason);
    assert.equal(snapshot.reasonCode, reason.code);
    assert.equal(snapshot.note, note);
    assert.equal(
      snapshot.reason,
      note ? `${reason.label}: ${note}` : reason.label,
    );
  });
});

test('T6-2-2: admin huy luu dung reasonCode cho tung lua chon', async () => {
  const calls = [];

  await withPatches(
    [
      [Order, 'findById', async () => makeOrder({ status: 'confirmed' })],
      [Order, 'findOneAndUpdate', orderUpdateMock(calls)],
      [Product, 'updateOne', async () => ({ modifiedCount: 1, matchedCount: 1 })],
    ],
    async () => {
      for (const reason of ADMIN_CANCEL_REASONS) {
        const note = noteForReason(reason);
        const result = await cancel({
          actorRole: 'admin',
          actorId: adminId,
          isOwner: false,
          reasonCode: reason.code,
          note,
        });
        assert.equal(result.status, 'cancelled');
      }
    },
  );

  const snapshots = cancelCallsOnly(calls);
  assert.equal(snapshots.length, ADMIN_CANCEL_REASONS.length);
  ADMIN_CANCEL_REASONS.forEach((reason, index) => {
    const snapshot = snapshots[index][2].$set.cancel;
    const note = noteForReason(reason);
    assert.equal(snapshot.reasonCode, reason.code);
    assert.equal(snapshot.note, note);
    assert.equal(
      snapshot.reason,
      note ? `${reason.label}: ${note}` : reason.label,
    );
    assert.equal(String(snapshot.by), String(adminId));
  });
});

test('T6-2-2: other thieu note bi tu choi truoc khi ghi DB', async () => {
  let casCalls = 0;

  await withPatches(
    [
      [Order, 'findById', async () => makeOrder()],
      [
        Order,
        'findOneAndUpdate',
        async () => {
          casCalls += 1;
          return makeOrder({ status: 'cancelled' });
        },
      ],
    ],
    async () => {
      const error = await cancel({ reasonCode: 'other', note: '' }).catch((err) => err);
      assert.equal(error.statusCode, 400);
      assert.equal(error.code, 'ORDER_CANCEL_REASON_INVALID');
      assert.match(error.message, /chi tiết lý do khác/i);
    },
  );

  assert.equal(casCalls, 0);
});

test('T6-2-2: admin other thieu note cung bi tu choi', async () => {
  await withPatches(
    [[Order, 'findById', async () => makeOrder({ status: 'confirmed' })]],
    async () => {
      const error = await cancel({
        actorRole: 'admin',
        actorId: adminId,
        isOwner: false,
        reasonCode: 'other',
        note: '   ',
      }).catch((err) => err);

      assert.equal(error.statusCode, 400);
      assert.equal(error.code, 'ORDER_CANCEL_REASON_INVALID');
    },
  );
});

test('T6-2-2: reasonCode khong hop le bi tu choi', async () => {
  await withPatches(
    [[Order, 'findById', async () => makeOrder()]],
    async () => {
      const error = await cancel({ reasonCode: 'not-a-real-code' }).catch((err) => err);
      assert.equal(error.statusCode, 400);
      assert.equal(error.code, 'ORDER_CANCEL_REASON_INVALID');
      assert.match(error.message, /không hợp lệ/i);
    },
  );
});

test('T6-2-1: transition huy don tra ve stockRestoredAt sau khi hoan kho', async () => {
  const calls = [];
  await withPatches(
    [
      [Order, 'findById', async () => makeOrder()],
      [Order, 'findOneAndUpdate', orderUpdateMock(calls)],
      [Product, 'updateOne', async () => ({ modifiedCount: 1, matchedCount: 1 })],
      [Product, 'exists', async () => ({ _id: productIdA })],
    ],
    async () => {
      const result = await transition(orderId, 'cancelled', {
        actor: 'customer',
        userId,
        note: 'Không còn nhu cầu',
        extra: { reasonCode: 'changed_mind' },
      });

      assert.equal(result.status, 'cancelled');
      assert.ok(result.stockRestoredAt instanceof Date);
      const cas = calls.find(
        (call) => call[0] === 'orderUpdate' && call[2].$set && call[2].$set.status === 'cancelled',
      );
      assert.equal(cas[2].$set.stockRestorePending, true);
      const finalMarker = calls.find(
        (call) => call[0] === 'orderUpdate' && call[2].$set && call[2].$set.stockRestoredAt,
      );
      assert.equal(finalMarker[2].$unset.stockRestorePending, 1);
      assert.ok(
        calls.some(
          (call) => call[0] === 'orderUpdate' && call[2].$set && call[2].$set.stockRestoredAt,
        ),
      );
    },
  );
});

test('B#15: huy don roi chay job doi soat khong cong kho lan hai', async () => {
  const restoreCalls = [];
  const cancelledHolder = { order: null };

  await withPatches(
    [
      [Order, 'findById', async () => makeOrder()],
      [Order, 'findOneAndUpdate', orderUpdateMock([])],
      [
        Product,
        'updateOne',
        async (filter, update) => {
          restoreCalls.push(['restore', filter, update]);
          return { modifiedCount: 1, matchedCount: 1 };
        },
      ],
    ],
    async () => {
      cancelledHolder.order = await cancel({
        note: 'Không còn nhu cầu',
        reasonCode: 'changed_mind',
      });
    },
  );

  assert.ok(cancelledHolder.order.stockRestoredAt instanceof Date);
  const afterCancel = restoreCalls.length;
  assert.equal(afterCancel, 1);

  const reconcileRestores = [];
  await withPatches(
    [
      [
        Order,
        'find',
        () => ({
          limit: async (size) => {
            assert.equal(size, 50);
            return [cancelledHolder.order];
          },
        }),
      ],
      [
        Product,
        'updateOne',
        async (filter, update) => {
          reconcileRestores.push([filter, update]);
          return { modifiedCount: 1, matchedCount: 1 };
        },
      ],
    ],
    async () => {
      const summary = await reconcileCancelledOrders();
      assert.equal(summary.found, 1);
      assert.equal(summary.skipped, 1);
      assert.equal(summary.restored, 0);
      assert.equal(summary.failed, 0);
    },
  );

  assert.equal(reconcileRestores.length, 0);
  assert.equal(restoreCalls.length, afterCancel);
});

test('B#15: marker ghi loi roi job doi soat retry khong cong kho lan hai', async () => {
  const cancelledOrder = makeOrder({ status: 'cancelled', stockRestorePending: true });
  const firstCalls = [];

  await withPatches(
    [
      [Order, 'findOneAndUpdate', orderUpdateMock(firstCalls, { failAddToSetOnce: true })],
      [
        Product,
        'updateOne',
        async (filter, update) => {
          firstCalls.push(['restore', filter, update]);
          return { modifiedCount: 1, matchedCount: 1 };
        },
      ],
      [console, 'error', () => {}],
    ],
    async () => {
      const error = await restoreCancelledOrderStock(cancelledOrder).catch((err) => err);
      assert.equal(error.code, 'ORDER_RESTOCK_FAILED');
    },
  );

  assert.equal(firstCalls.filter((call) => call[0] === 'restore').length, 1);

  const retryCalls = [];
  await withPatches(
    [
      [
        Order,
        'find',
        () => ({
          limit: async (size) => {
            assert.equal(size, 50);
            return [cancelledOrder];
          },
        }),
      ],
      [Order, 'findOneAndUpdate', orderUpdateMock(retryCalls)],
      [
        Product,
        'updateOne',
        async (filter, update) => {
          retryCalls.push(['restore', filter, update]);
          return { modifiedCount: 0, matchedCount: 0 };
        },
      ],
      [
        Product,
        'exists',
        async (filter) => {
          retryCalls.push(['exists', filter]);
          return { _id: productIdA };
        },
      ],
    ],
    async () => {
      const summary = await reconcileCancelledOrders();
      assert.equal(summary.found, 1);
      assert.equal(summary.restored, 1);
      assert.equal(summary.failed, 0);
    },
  );

  const retryRestores = retryCalls.filter((call) => call[0] === 'restore');
  assert.equal(retryRestores.length, 1);
  assert.ok(retryRestores[0][1].restockMarkers.$ne);
  assert.ok(retryRestores[0][2].$inc['variants.$.stock'] > 0);
  const finalMarker = retryCalls.find(
    (call) => call[0] === 'orderUpdate' && call[2].$set && call[2].$set.stockRestoredAt,
  );
  assert.equal(finalMarker[2].$unset.stockRestorePending, 1);
  const existsCall = retryCalls.find((call) => call[0] === 'exists');
  assert.ok(existsCall);
  assert.equal(existsCall[1].restockMarkers, retryRestores[0][1].restockMarkers.$ne);
});
