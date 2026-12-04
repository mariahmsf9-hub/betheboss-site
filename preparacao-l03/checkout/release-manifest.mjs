// Reference implementation for direct-distribution clients and publication checks.
const OFFICIAL_HOST = 'betheboss-site.murilomcf.workers.dev';
const HASH = /^[a-f0-9]{64}$/i;
const PACKAGE = 'com.mycompany.betheboss';

export function updateStatus(manifest, {channel, current, pinnedSigner}) {
  if (!Number.isSafeInteger(current) || current < 1 || channel !== 'direct' ||
      manifest?.channel !== channel || manifest.package_name !== PACKAGE ||
      !Number.isSafeInteger(manifest.version_code) ||
      !Number.isSafeInteger(manifest.min_supported) || manifest.min_supported < 1 ||
      manifest.min_supported > manifest.version_code ||
      !HASH.test(manifest.sha256) || !HASH.test(manifest.signer_sha256) ||
      !HASH.test(pinnedSigner) || manifest.signer_sha256.toLowerCase() !== pinnedSigner.toLowerCase()) return null;
  const official = new RegExp('^https://' + OFFICIAL_HOST.replaceAll('.', '\\.') +
    '/downloads/(?:[A-Za-z0-9_-]+/)*[A-Za-z0-9._-]+\\.apk$');
  if (typeof manifest.download_url !== 'string' || manifest.download_url.includes('..') ||
      !official.test(manifest.download_url) || manifest.version_code <= current) return null;
  return {
    required: current < manifest.min_supported,
    url: manifest.download_url, version: manifest.version_code,
    sha256: manifest.sha256.toLowerCase(), notes: manifest.notes,
  };
}
