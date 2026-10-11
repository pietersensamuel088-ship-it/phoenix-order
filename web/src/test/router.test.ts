import type React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { currentPath, linkHandler, navigate, usePath } from '../app/router';

afterEach(() => history.replaceState(null, '', '/'));

const click = (extra: Partial<React.MouseEvent> = {}) => ({ button: 0, preventDefault: vi.fn(), ...extra }) as unknown as React.MouseEvent;

describe('router', () => {
  it('normalises trailing slashes', () => {
    history.replaceState(null, '', '/command-center/');
    expect(currentPath()).toBe('/command-center');
    history.replaceState(null, '', '/');
    expect(currentPath()).toBe('/');
  });
  it('navigate updates usePath subscribers', () => {
    const { result } = renderHook(() => usePath());
    act(() => navigate('/member/profile'));
    expect(result.current).toBe('/member/profile');
    act(() => navigate('/member/steam', { replace: true }));
    expect(result.current).toBe('/member/steam');
  });
  it('plain clicks navigate in-app; modified clicks open a new tab', () => {
    const after = vi.fn(), open = vi.spyOn(window, 'open').mockImplementation(() => null);
    const plain = click();
    linkHandler('/command-center/loa', after)(plain);
    expect(location.pathname).toBe('/command-center/loa');
    expect(plain.preventDefault).toHaveBeenCalled();
    expect(after).toHaveBeenCalled();
    linkHandler('/x')(click({ ctrlKey: true }));
    expect(open).toHaveBeenCalledWith('/x', '_blank');
    // Real links: the browser opens the tab itself, so we must not open a second one.
    open.mockClear();
    const anchor = document.createElement('a');
    linkHandler('/y')(click({ ctrlKey: true, currentTarget: anchor } as Partial<React.MouseEvent>));
    expect(open).not.toHaveBeenCalled();
    open.mockRestore();
  });
});
