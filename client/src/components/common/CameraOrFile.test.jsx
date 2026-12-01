import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import CameraOrFile, { movePage } from './CameraOrFile.jsx';
import { checkSignedPages } from '../../lib/signedReports.js';

const img = (name, size = 1000, type = 'image/jpeg') => ({ name, size, type });

describe('CameraOrFile', () => {
  it('offers Upload file and Take photos for signed copies', () => {
    const html = renderToStaticMarkup(<CameraOrFile onChange={() => {}} />);
    expect(html).toContain('Upload file');
    expect(html).toContain('Take photos');
  });

  it('offers a single Take photo for supporting documents', () => {
    const html = renderToStaticMarkup(<CameraOrFile multiplePhotos={false} onChange={() => {}} />);
    expect(html).toContain('Take photo');
    expect(html).not.toContain('Take photos');
  });

  it('moves a page up or down and keeps the ends in place', () => {
    const pages = ['a', 'b', 'c'];
    expect(movePage(pages, 1, -1)).toEqual(['b', 'a', 'c']);
    expect(movePage(pages, 1, 1)).toEqual(['a', 'c', 'b']);
    expect(movePage(pages, 0, -1)).toEqual(pages);
    expect(movePage(pages, 2, 1)).toEqual(pages);
  });
});

describe('checkSignedPages', () => {
  it('needs at least one photo, at most 10, images only, 15 MB each', () => {
    expect(checkSignedPages([])).toBe('Take a photo of every signed page.');
    expect(checkSignedPages(Array.from({ length: 11 }, (_, i) => img(`p${i}.jpg`)))).toBe('Attach at most 10 page photos.');
    expect(checkSignedPages([img('a.pdf', 10, 'application/pdf')])).toBe('Photos must be JPEG, PNG or WebP.');
    expect(checkSignedPages([img('big.jpg', 16 * 1024 * 1024)])).toBe('Each page photo can be at most 15 MB.');
    expect(checkSignedPages([img('a.jpg'), img('b.png', 10, 'image/png')])).toBeNull();
  });
});
