/**
 * Nguồn duy nhất cho JWT_SECRET.
 *
 * Dùng chung cho tokenService, adminReauthToken và accountVault (dev) để tránh
 * lặp lại logic đọc biến môi trường ở nhiều nơi, đồng thời chặn secret quá yếu:
 * secret ngắn làm token dễ bị đoán/brute-force và làm yếu luôn khóa vault ở dev.
 */
const MIN_JWT_SECRET_LENGTH = 32;

const getJwtSecret = () => {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error('Thiếu JWT_SECRET trong biến môi trường');
  }
  if (secret.length < MIN_JWT_SECRET_LENGTH) {
    throw new Error(
      `JWT_SECRET phải có ít nhất ${MIN_JWT_SECRET_LENGTH} ký tự (hiện tại ${secret.length})`,
    );
  }
  return secret;
};

module.exports = { getJwtSecret, MIN_JWT_SECRET_LENGTH };
