import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { ImageViewerPanel } from './ImageViewer.jsx';

const img = (n) => ({ url: `https://x/p${n}.jpg`, alt: `Photo ${n}` });

describe('ImageViewerPanel', () => {
  it('one photo: no arrows and no thumbnails', () => {
    const html = renderToStaticMarkup(<ImageViewerPanel images={[img(1)]} index={0} onIndex={vi.fn()} onClose={vi.fn()} />);
    expect(html).not.toContain('Next photo');
    expect(html).not.toContain('data-thumb');
    expect(html).toContain('Open in new tab');
    expect(html).toContain('Download');
  });
  it('several photos: "Photo 2 of 3", arrows and one thumbnail each', () => {
    const html = renderToStaticMarkup(<ImageViewerPanel images={[img(1), img(2), img(3)]} index={1} onIndex={vi.fn()} onClose={vi.fn()} />);
    expect(html).toContain('Photo 2 of 3');
    expect(html).toContain('Next photo');
    expect(html).toContain('Previous photo');
    expect(html.match(/data-thumb/g)).toHaveLength(3);
  });
});

describe('photo links', () => {
  it('stay real links to the file (Ctrl / middle click still open a tab)', async () => {
    const { default: ReportPhotos } = await import('../progress/ReportPhotos.jsx');
    const html = renderToStaticMarkup(<ReportPhotos photos={[{ id: 'a', url: 'https://x/a.jpg' }, { id: 'b', url: null }, { id: 'c', url: 'https://x/c.jpg' }]} />);
    expect(html).toContain('href="https://x/a.jpg"');
    expect(html).toContain('href="https://x/c.jpg"');
    expect(html).toContain('Photo unavailable');
  });
});
