const { containsBannedWords } = require('../src/config/bannedWords');

describe('Bộ lọc từ ngữ không phù hợp cho bình luận', () => {
  test.each([
    'dịt mẹ mày',
    'd.i.t me may',
    'dmm',
    'đ!t',
  ])('chặn bình luận chứa từ cấm: %s', (text) => {
    expect(containsBannedWords(text)).toBe(true);
  });

  test.each([
    'Áo đẹp, mình mặc vừa',
    'lô hàng',
  ])('không chặn bình luận hợp lệ: %s', (text) => {
    expect(containsBannedWords(text)).toBe(false);
  });
});
