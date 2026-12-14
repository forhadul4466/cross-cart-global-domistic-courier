import { describe, it, expect } from 'vitest';
import {
  detectMimeFromMagic,
  scanBuffer,
} from '../../../src/modules/upload/services/upload.service';

const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
const webp = Buffer.concat([Buffer.from('RIFF'), Buffer.from([0x24, 0x00, 0x00, 0x00]), Buffer.from('WEBPVP8 ')]);
const pdf = Buffer.from('%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n');

describe('upload magic-byte detection', () => {
  it('detects JPEG, PNG, WEBP and PDF by content', () => {
    expect(detectMimeFromMagic(jpeg)).toBe('image/jpeg');
    expect(detectMimeFromMagic(png)).toBe('image/png');
    expect(detectMimeFromMagic(webp)).toBe('image/webp');
    expect(detectMimeFromMagic(pdf)).toBe('application/pdf');
  });

  it('rejects unknown/empty content', () => {
    expect(detectMimeFromMagic(Buffer.from('GIF89a'))).toBeNull();
    expect(detectMimeFromMagic(Buffer.from('hello world'))).toBeNull();
    expect(detectMimeFromMagic(Buffer.alloc(0))).toBeNull();
  });

  it('rejects a script/executable masquerading as an image', () => {
    expect(detectMimeFromMagic(Buffer.from('MZ\x90\x00'))).toBeNull();
    expect(() => scanBuffer(Buffer.from('#!/bin/sh\nrm -rf /'), 'image/png')).toThrow(
      /not allowed/i,
    );
    expect(() => scanBuffer(Buffer.from('MZ\x90\x00payload'), 'image/jpeg')).toThrow(
      /not allowed/i,
    );
  });

  it('rejects PDFs with active or embedded content', () => {
    expect(() => scanBuffer(Buffer.from('%PDF-1.7\n/JavaScript (alert(1))'), 'application/pdf')).toThrow(
      /active or embedded content/i,
    );
    expect(() => scanBuffer(Buffer.from('%PDF-1.7\n/Launch /Action'), 'application/pdf')).toThrow(
      /active or embedded content/i,
    );
    expect(() => scanBuffer(Buffer.from('%PDF-1.7\n/EmbeddedFile'), 'application/pdf')).toThrow(
      /active or embedded content/i,
    );
  });

  it('accepts a plain PDF and empty-looking image header', () => {
    expect(() => scanBuffer(pdf, 'application/pdf')).not.toThrow();
    expect(() => scanBuffer(jpeg, 'image/jpeg')).not.toThrow();
  });

  it('rejects an empty buffer', () => {
    expect(() => scanBuffer(Buffer.alloc(0), 'image/png')).toThrow(/empty/i);
  });
});
