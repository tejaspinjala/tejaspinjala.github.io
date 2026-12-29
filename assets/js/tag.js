// What goes on the tag. Phones open the first record on their own, so the link must be a real web address.
export function tagMessage(link) {
  let url;
  try { url = new URL(link.trim()); } catch { throw new Error('That isn’t a full web address. It should start with https://'); }
  if (url.protocol !== 'https:') throw new Error('Use an address that starts with https://');
  return { records: [{ recordType: 'url', data: url.href }] };
}

export function readable(records) {
  const first = [...records].find((r) => r.recordType === 'url' || r.recordType === 'absolute-url');
  return first ? new TextDecoder().decode(first.data) : '';
}

// Bytes on the tag: record header, type, prefix code, then the address without "https://" (the prefix code stands for it).
export const tagBytes = (link) => new TextEncoder().encode(link.replace(/^https:\/\/(www\.)?/, '')).length + 5 + 3;

export const problem = (e) => ({
  NotAllowedError: 'Chrome needs permission to use NFC. Allow it in the site settings, then try again.',
  NotSupportedError: 'This phone has no NFC, or the tag isn’t a type it can write.',
  NotReadableError: 'NFC is switched off. Turn it on in Android settings, then try again.',
  NetworkError: 'The tag moved away or is locked. Hold the phone still against it and try again.',
  AbortError: 'Stopped.',
}[e.name] ?? e.message);
