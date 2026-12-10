class ErrorResponse extends Error {
  constructor(message, statusCode, options = {}) {
    super(message);
    this.statusCode = statusCode;
    if (options.code) this.code = options.code;
    if (options.data !== undefined) this.data = options.data;
  }
}

module.exports = ErrorResponse;
