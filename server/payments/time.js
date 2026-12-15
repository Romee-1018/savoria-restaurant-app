// Gateways in Pakistan expect Pakistan time (UTC+5, no daylight saving)
// in the format yyyyMMddHHmmss.
const pktTimestamp = (date = new Date()) => {
  const pkt = new Date(date.getTime() + 5 * 60 * 60 * 1000);
  const pad = (n) => String(n).padStart(2, "0");
  return (
    pkt.getUTCFullYear() +
    pad(pkt.getUTCMonth() + 1) +
    pad(pkt.getUTCDate()) +
    pad(pkt.getUTCHours()) +
    pad(pkt.getUTCMinutes()) +
    pad(pkt.getUTCSeconds())
  );
};

module.exports = { pktTimestamp };
