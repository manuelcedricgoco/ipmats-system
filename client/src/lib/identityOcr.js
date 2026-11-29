let enginePromise;

function normalize(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim();
}

/** Compare names in memory; never return or persist the OCR text itself. */
export function summarizeIdentityOcr(items, applicantName) {
  const lines = (Array.isArray(items) ? items : [])
    .filter((item) => typeof item?.text === 'string' && item.text.trim())
    .map((item) => item.text.trim());
  const text = normalize(lines.join(' '));
  const expected = [...new Set(normalize(applicantName).split(' ').filter((part) => part.length > 1))];
  const found = expected.filter((part) => (` ${text} `).includes(` ${part} `)).length;
  const enoughText = text.replaceAll(' ', '').length >= 24 && lines.length >= 3;

  if (!enoughText || expected.length < 2) {
    return {
      status: 'needs_review',
      summary: 'PaddleOCR could not read enough ID text or the applicant name is too short to compare. Review the image manually.',
    };
  }

  const requiredMatches = Math.max(2, Math.ceil(expected.length * 0.65));
  if (found >= requiredMatches) {
    return {
      status: 'name_match',
      summary: `The applicant name appears to match the ID text (${found} of ${expected.length} name parts found). This does not verify ID authenticity.`,
    };
  }

  return {
    status: 'name_mismatch',
    summary: `The applicant name was not sufficiently matched in the ID text (${found} of ${expected.length} name parts found). Review the image manually; OCR can misread text.`,
  };
}

async function getEngine() {
  enginePromise ||= import('@paddleocr/paddleocr-js').then(({ PaddleOCR }) => PaddleOCR.create({
    lang: 'tl',
    ocrVersion: 'PP-OCRv6',
    worker: true,
    ortOptions: { backend: 'wasm', numThreads: 1, simd: true },
  })).catch((error) => {
    enginePromise = null;
    throw error;
  });
  return enginePromise;
}

/** Runs PaddleOCR in the Admin's browser. The private ID image is never sent to an OCR server. */
export async function screenIdentityDocument(imageUrl, applicantName) {
  if (!imageUrl) throw new Error('No ID image is available for screening.');
  const response = await fetch(imageUrl, {
    cache: 'no-store',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
  });
  if (!response.ok) throw new Error('The private ID image could not be loaded. Reopen the request and try again.');
  const image = await response.blob();
  const engine = await getEngine();
  const [result] = await engine.predict(image);
  return summarizeIdentityOcr(result?.items, applicantName);
}
