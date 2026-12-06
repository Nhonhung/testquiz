// ================================================================
// WHITELIST DÙNG CHUNG — CHỈ SỬA Ở ĐÂY DUY NHẤT!
// Được dùng bởi cả /api/log.js (kiểm tra tên khi ghi log)
// và /api/status.js (báo cho web biết user có được bypass hay không)
// ================================================================

// KHÔNG còn danh sách cứng trong repo (ai biết tiền tố mã máy / IP admin đều thấy được code này).
// Đặt whitelist bằng biến môi trường Vercel hoặc lệnh bot /whitelist (bảng `whitelist`):
const DEFAULT_BYPASS_IPS = [];
const DEFAULT_BYPASS_VID_PREFIXES = [];

// Biến môi trường Vercel (ngăn cách bằng dấu phẩy):
//   NAME_BYPASS_IPS=1.2.3.4,5.6.7.8
//   NAME_BYPASS_VIDS=abcd1234,efgh5678
function getBypassLists() {
  const envIPs = String(process.env.NAME_BYPASS_IPS || '')
    .split(',').map(x => x.trim()).filter(Boolean);
  const envVIDs = String(process.env.NAME_BYPASS_VIDS || '')
    .split(',').map(x => x.trim().toLowerCase()).filter(Boolean);
  return {
    ips: DEFAULT_BYPASS_IPS.concat(envIPs),
    vids: DEFAULT_BYPASS_VID_PREFIXES.concat(envVIDs).map(x => x.toLowerCase())
  };
}

function isBypass(ip, visitorId) {
  const { ips, vids } = getBypassLists();
  if (ips.includes(ip)) return true;
  if (visitorId) {
    const vid = String(visitorId).toLowerCase();
    if (vids.some(p => vid.startsWith(p))) return true;
  }
  return false;
}

module.exports = {
  getBypassLists,
  isBypass,
  DEFAULT_BYPASS_IPS,
  DEFAULT_BYPASS_VID_PREFIXES
};
