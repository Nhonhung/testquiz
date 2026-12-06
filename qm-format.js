/* qm-format.js — định dạng file bộ đề RIÊNG của Quizgame mới ("niêm phong" bằng AES-256-GCM).
   • File .json đã niêm phong chỉ là một "phong bì" { format, iv, data } — web cũ (nuydthw.github.io/quizgame-zls) đọc không ra câu hỏi nào.
   • Quizgame mới tự mở phong bì khi nhập file; mọi file xuất ra từ Quizgame mới cũng được niêm phong.
   • Dùng chung trình duyệt + Node (scripts/convert-json.js).
   LƯU Ý: khóa nằm trong mã nguồn của web nên đây là rào cản chống dùng nhầm / chống copy thông thường, KHÔNG phải bảo mật tuyệt đối. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('crypto').webcrypto);
  else root.QMF = factory(root.crypto);
})(typeof self !== 'undefined' ? self : this, function (wc) {
  'use strict';
  var FORMAT = 'quizgame-nextgen', VERSION = 1;
  var SECRET = 'zls·quizgame-nextgen·bo-de·v1·7f3a9c1e5b2d4086';   // đổi chuỗi này nếu muốn "đổi khóa" (file cũ sẽ không mở được nữa)
  var enc = new TextEncoder(), dec = new TextDecoder();
  var keyP = null;

  function subtle() { if (!wc || !wc.subtle) throw new Error('Trình duyệt không hỗ trợ mã hóa (cần mở trang bằng https). Hãy dùng Chrome / Safari / Edge mới.'); return wc.subtle; }
  function key() {
    if (!keyP) keyP = subtle().digest('SHA-256', enc.encode(SECRET)).then(function (h) { return subtle().importKey('raw', h, 'AES-GCM', false, ['encrypt', 'decrypt']); });
    return keyP;
  }
  function toB64(u8) {
    if (typeof Buffer !== 'undefined') return Buffer.from(u8).toString('base64');
    var s = '', i = 0; for (; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    return btoa(s);
  }
  function fromB64(b) {
    if (typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(b, 'base64'));
    var s = atob(b), u = new Uint8Array(s.length), i = 0; for (; i < s.length; i++) u[i] = s.charCodeAt(i); return u;
  }
  function isSealed(d) { return !!d && typeof d === 'object' && !Array.isArray(d) && d.format === FORMAT && typeof d.data === 'string' && typeof d.iv === 'string'; }

  // obj = { name, timePerQ, hints, questions } → phong bì
  function seal(obj) {
    return key().then(function (k) {
      var iv = wc.getRandomValues(new Uint8Array(12));
      return subtle().encrypt({ name: 'AES-GCM', iv: iv, additionalData: enc.encode(FORMAT) }, k, enc.encode(JSON.stringify(obj))).then(function (ct) {
        var qs = Array.isArray(obj) ? obj : (obj && obj.questions) || [];
        return {
          format: FORMAT, v: VERSION,
          note: 'File bộ đề đã mã hóa — chỉ mở được bằng Quizgame mới. Các web / phiên bản cũ không đọc được file này.',
          name: (obj && obj.name) || '', count: qs.length,
          iv: toB64(iv), data: toB64(new Uint8Array(ct))
        };
      });
    });
  }
  // phong bì → obj gốc (ném lỗi nếu bị sửa / sai khóa)
  function unseal(env) {
    if (!isSealed(env)) return Promise.reject(new Error('Không phải file bộ đề của Quizgame mới.'));
    return key().then(function (k) {
      return subtle().decrypt({ name: 'AES-GCM', iv: fromB64(env.iv), additionalData: enc.encode(FORMAT) }, k, fromB64(env.data));
    }).then(function (pt) { return JSON.parse(dec.decode(pt)); },
      function () { throw new Error('File bộ đề bị hỏng hoặc đã bị chỉnh sửa, không mở được.'); });
  }
  // text của file .json → dữ liệu bộ đề (tự mở phong bì nếu có). acceptPlain=false → từ chối JSON thường.
  function read(text, acceptPlain) {
    return new Promise(function (resolve, reject) {
      var d; try { d = JSON.parse(String(text).replace(/^﻿/, '')); } catch (e) { return reject(e); }
      if (isSealed(d)) return unseal(d).then(resolve, reject);
      if (acceptPlain === false) return reject(new Error('Chỉ nhận file bộ đề đã niêm phong (tải từ Quizgame mới / trang tìm file).'));
      resolve(d);
    });
  }
  return { FORMAT: FORMAT, VERSION: VERSION, isSealed: isSealed, seal: seal, unseal: unseal, read: read };
});
