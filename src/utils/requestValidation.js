const mongoose = require('mongoose');
const { buildPagination, readPositiveInt } = require('./productFilter');

const isValidObjectId = (value) =>
  mongoose.isObjectIdOrHexString(String(value || ''));

module.exports = {
  buildPagination,
  isValidObjectId,
  readPositiveInt,
};
