const net = require('net');

// Blocks obvious SSRF targets: the server will fetch user-supplied URLs,
// so loopback / private / link-local hosts are rejected.
// Limitation: does not resolve DNS, so a public name pointing to a private IP is not caught.
function isPrivateHost(hostname) {
  const host = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) return true;
  if (net.isIPv4(host)) {
    const [a, b] = host.split('.').map(Number);
    return (
      a === 10 || a === 127 || a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    );
  }
  if (net.isIPv6(host)) {
    return host === '::1' || host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80');
  }
  return false;
}

function validateMonitorUrl(value) {
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    return 'Must be a valid URL (include http:// or https://)';
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) return 'Only http and https URLs are allowed';
  if (isPrivateHost(parsed.hostname)) return 'Private, local and loopback addresses are not allowed';
  return null;
}

module.exports = { isPrivateHost, validateMonitorUrl };
