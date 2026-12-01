const mongoose = require('mongoose');
const { buildPagination, readPositiveInt } = require('./productFilter');

const isValidObjectId = (value) =>
  mongoose.Types.ObjectId.isValid(String(value || ''));

module.exports = {
  buildPagination,
  isValidObjectId,
  readPositiveInt,
};
