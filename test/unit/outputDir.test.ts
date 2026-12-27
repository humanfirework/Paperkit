import { describe, it, expect, beforeEach } from 'vitest';
import {
  dirOf,
  joinPath,
  readLastOutputDir,
  rememberOutputDir,
  resolveOutputDir,
} from '../../src/modules/_shared/outputDir';

// test/unit/outputDir.test.ts
// Pure helpers behind the "remember last output directory + fall back to the
// source file's directory" rule shared by every converter module.

describe('outputDir helpers', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('dirOf handles Windows and POSIX paths', () => {
    expect(dirOf('C:\\Users\\me\\Pictures\\a.png')).toBe('C:\\Users\\me\\Pictures');
    expect(dirOf('/home/me/pics/a.png')).toBe('/home/me/pics');
    expect(dirOf('a.png')).toBe('a.png');
    expect(dirOf('')).toBe('');
  });

  it('joinPath matches the separator style of the directory', () => {
    expect(joinPath('C:\\out\\', 'a.mp3')).toBe('C:\\out\\a.mp3');
    expect(joinPath('/tmp/out/', 'a.mp3')).toBe('/tmp/out/a.mp3');
    expect(joinPath('', 'a.mp3')).toBe('a.mp3');
  });

  it('resolveOutputDir prefers the explicit pick', () => {
    expect(resolveOutputDir('D:\\done', ['C:\\in\\a.png'])).toBe('D:\\done');
    expect(resolveOutputDir('  D:\\done  ', [])).toBe('D:\\done');
  });

  it('resolveOutputDir falls back to the first queued file with a path', () => {
    expect(
      resolveOutputDir('', [
        { path: '' },
        { path: 'C:\\Users\\me\\Videos\\demo.mp4' },
        { path: 'C:\\Users\\me\\Videos\\other.mp4' },
      ]),
    ).toBe('C:\\Users\\me\\Videos');
    expect(resolveOutputDir(undefined, ['/home/me/music/song.ncm'])).toBe('/home/me/music');
  });

  it('resolveOutputDir returns empty string when nothing is resolvable', () => {
    expect(resolveOutputDir('', [])).toBe('');
    expect(resolveOutputDir('', [{ path: '' }, { path: '' }])).toBe('');
  });

  it('rememberOutputDir / readLastOutputDir round-trip per module', () => {
    expect(readLastOutputDir('image-converter')).toBe('');
    rememberOutputDir('image-converter', 'D:\\out');
    expect(readLastOutputDir('image-converter')).toBe('D:\\out');
    // Other modules stay untouched.
    expect(readLastOutputDir('audio-converter')).toBe('');
    // Empty string clears the stored value.
    rememberOutputDir('image-converter', '');
    expect(readLastOutputDir('image-converter')).toBe('');
  });
});