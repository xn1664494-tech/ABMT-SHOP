const getDbName = (uri) => {
  const match = /^mongodb(?:\+srv)?:\/\/[^/]+\/([^?]*)/.exec(String(uri || ''));
  return match ? decodeURIComponent(match[1]) : '';
};

const isProductionDbName = (dbName) => {
  const normalized = String(dbName || '').trim().toLowerCase();
  return normalized === 'abmt_shop_prod' || normalized.includes('prod');
};

const assertSeedAllowed = ({ uri, confirm, envName = 'SEED_CONFIRM' }) => {
  if (!uri) {
    throw new Error('Thieu MONGODB_URI trong bien moi truong.');
  }

  const dbName = getDbName(uri);
  if (!dbName) {
    throw new Error('Khong xac dinh duoc dbName tu MONGODB_URI.');
  }
  if (isProductionDbName(dbName)) {
    throw new Error(`Tu choi seed vao database production "${dbName}".`);
  }
  if (String(confirm || '') !== dbName) {
    throw new Error(`Yeu cau ${envName}="${dbName}" de xac nhan dung database seed.`);
  }

  return dbName;
};

module.exports = {
  assertSeedAllowed,
  getDbName,
  isProductionDbName,
};
