import { beforeEach, describe, expect, it } from 'vitest';
import { useModulePrefs } from '../../src/store/useModulePrefs';

// src/test — module enablement must never hide the plugin center itself,
// otherwise the user has no UI left to re-enable anything.

describe('useModulePrefs', () => {
  beforeEach(() => {
    localStorage.clear();
    useModulePrefs.setState({ disabled: [] });
  });

  it('never disables the plugin center', () => {
    useModulePrefs.getState().disable('plugins-center');
    expect(useModulePrefs.getState().disabled).toEqual([]);

    useModulePrefs.getState().toggle('plugins-center');
    expect(useModulePrefs.getState().disabled).toEqual([]);
  });

  it('toggles a normal module on and off', () => {
    useModulePrefs.getState().toggle('image-compressor');
    expect(useModulePrefs.getState().disabled).toEqual(['image-compressor']);

    useModulePrefs.getState().toggle('image-compressor');
    expect(useModulePrefs.getState().disabled).toEqual([]);
  });
});
