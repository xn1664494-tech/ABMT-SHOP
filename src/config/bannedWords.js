'use strict';

/**
 * Bộ lọc từ ngữ không phù hợp cho bình luận đánh giá.
 *
 * Cách chuẩn hóa (dùng chung cho cả nội dung và danh sách từ cấm):
 * - lowercase, NFD bỏ dấu, đ -> d
 * - đổi ký tự leet phổ biến (0->o, 1->i, 3->e, 4->a, @->a, $->s, !->i)
 * - bỏ ký tự phân cách chèn giữa chữ (. - _ *)
 * - gộp chữ lặp liên tiếp và gộp các chữ cái đơn bị tách rời ("d i t" -> "dit")
 * - so khớp theo ranh giới từ để tránh chặn nhầm từ bình thường.
 *
 * Một số từ sau khi bỏ dấu trùng với từ thông dụng ("các"/"cặc",
 * "buổi"/"buồi", "lớn"/"lồn", "dẻo"/"đéo", "dù"/"đụ") nên được kiểm tra
 * thêm ở dạng giữ nguyên dấu (BANNED_EXACT_WORDS).
 */

const BANNED_WORDS = [
  'dit',
  'djt',
  'dit me',
  'dit me may',
  'ditmemay',
  'dume',
  'dumay',
  'duma',
  'dcm',
  'dmm',
  'dm',
  'dkm',
  'dkmm',
  'dme',
  'vcl',
  'vkl',
  'vl',
  'cmm',
  'cmn',
  'clm',
  'loz',
  'me may',
  'oc cho',
  'occho',
  'suc vat',
  'sucvat',
  'do cho',
  'docho',
  'cho chet',
  'chet me',
  'chetme',
  'con cac',
  'cai lon',
];

const BANNED_EXACT_WORDS = [
  'cặc',
  'buồi',
  'lồn',
  'đéo',
  'đụ',
  'địt',
  'đm',
  'mẹ mày',
  'óc chó',
  'súc vật',
];

const LEET_MAP = {
  0: 'o',
  1: 'i',
  3: 'e',
  4: 'a',
  '@': 'a',
  $: 's',
  '!': 'i',
};

function applyLeet(text) {
  return String(text || '').replace(/[0134@$!]/g, (ch) => LEET_MAP[ch] || ch);
}

function collapseSingleLetters(text) {
  let out = text;
  let previous;
  do {
    previous = out;
    out = out.replace(/([a-z0-9]) (?=[a-z0-9](?: |$))/g, '$1');
  } while (out !== previous);
  return out;
}

/** Chuẩn hóa mạnh: bỏ dấu, bỏ phân cách, gộp chữ lặp, chỉ còn [a-z0-9 ] */
function normalizeForFilter(value) {
  let text = String(value === undefined || value === null ? '' : value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/đ/g, 'd');

  text = applyLeet(text);
  text = text.replace(/[.\-_*]+/g, '');
  text = text.replace(/[^a-z0-9]+/g, ' ').trim();
  text = text.replace(/(.)\1+/g, '$1');
  text = collapseSingleLetters(text);
  return text.replace(/\s+/g, ' ').trim();
}

/** Chuẩn hóa nhưng giữ dấu tiếng Việt để phân biệt các từ đồng âm sau khi bỏ dấu. */
function normalizeKeepDiacritics(value) {
  let text = String(value === undefined || value === null ? '' : value)
    .toLowerCase();

  text = applyLeet(text);
  text = text.replace(/[.\-_*]+/g, '');
  text = text.replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  text = text.replace(/(.)\1+/gu, '$1');
  text = collapseSingleLetters(text);
  return text.replace(/\s+/g, ' ').trim();
}

const NORMALIZED_BANNED = BANNED_WORDS.map(normalizeForFilter).filter(Boolean);
const NORMALIZED_BANNED_EXACT = BANNED_EXACT_WORDS.map(normalizeKeepDiacritics).filter(Boolean);

function pad(text) {
  return ' ' + text + ' ';
}

function matchIn(list, padded) {
  for (let i = 0; i < list.length; i += 1) {
    if (padded.indexOf(' ' + list[i] + ' ') !== -1) return list[i];
  }
  return null;
}

/** Trả về từ cấm đầu tiên tìm thấy, hoặc null. */
function findBannedWord(value) {
  const normalized = normalizeForFilter(value);
  if (normalized) {
    const hit = matchIn(NORMALIZED_BANNED, pad(normalized));
    if (hit) return hit;
  }

  const exact = normalizeKeepDiacritics(value);
  if (exact) {
    const hitExact = matchIn(NORMALIZED_BANNED_EXACT, pad(exact));
    if (hitExact) return hitExact;
  }

  return null;
}

/** Trả về tất cả từ/cụm từ cấm khớp trong nội dung, không trùng lặp. */
function findBannedWords(value) {
  const found = [];

  const normalized = normalizeForFilter(value);
  if (normalized) {
    const padded = pad(normalized);
    NORMALIZED_BANNED.forEach((word) => {
      if (!word || padded.indexOf(' ' + word + ' ') === -1) return;
      if (found.includes(word)) return;
      found.push(word);
    });
  }

  // Chỉ giữ cụm dài hơn khi một từ/cụm ngắn hơn nằm bên trong cụm dài.
  const compact = found
    .filter((word) => !found.some((other) => other !== word && other.length > word.length && other.includes(word)))
    .sort((a, b) => a.localeCompare(b, 'vi'));

  const exact = normalizeKeepDiacritics(value);
  if (exact) {
    const paddedExact = pad(exact);
    NORMALIZED_BANNED_EXACT.forEach((word) => {
      if (!word || paddedExact.indexOf(' ' + word + ' ') === -1) return;
      if (compact.includes(word)) return;
      compact.push(word);
    });
  }

  return compact;
}

function containsBannedWords(value) {
  return findBannedWord(value) !== null;
}

module.exports = {
  BANNED_WORDS,
  BANNED_EXACT_WORDS,
  normalizeForFilter,
  normalizeKeepDiacritics,
  findBannedWord,
  findBannedWords,
  containsBannedWords,
};
