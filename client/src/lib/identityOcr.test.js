import { describe, expect, it } from 'vitest';
import { summarizeIdentityOcr } from './identityOcr.js';

const readableIdText = [
  { text: 'REPUBLIC OF THE PHILIPPINES' },
  { text: 'DEPARTMENT OF PUBLIC WORKS AND HIGHWAYS' },
  { text: 'MARIA SANTOS DELA CRUZ' },
  { text: 'EMPLOYEE IDENTIFICATION CARD' },
];

describe('summarizeIdentityOcr', () => {
  it('reports a name match without returning OCR personal data', () => {
    const result = summarizeIdentityOcr(readableIdText, 'Maria Santos Dela Cruz');
    expect(result.status).toBe('name_match');
    expect(result.summary).toContain('does not verify ID authenticity');
    expect(JSON.stringify(result)).not.toContain('MARIA');
  });

  it('flags a mismatch when readable text has a different name', () => {
    const result = summarizeIdentityOcr(readableIdText, 'Juan Miguel Reyes');
    expect(result.status).toBe('name_mismatch');
  });

  it('requests human review when OCR has too little text', () => {
    const result = summarizeIdentityOcr([{ text: 'ID' }], 'Maria Santos');
    expect(result.status).toBe('needs_review');
  });

  it('requests human review when fewer than two name parts can be checked', () => {
    const result = summarizeIdentityOcr(readableIdText, 'Jo');
    expect(result.status).toBe('needs_review');
  });
});
