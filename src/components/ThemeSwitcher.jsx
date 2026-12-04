import React from 'react';
import { APP_THEMES } from '../constants/themes.js';

export default function ThemeSwitcher({ themeKey, onChangeTheme }) {
  return (
    <div
      className="theme-switcher-pill flex align-items-center gap-1 p-1 border-round-3xl"
      role="group"
      aria-label="Color Theme Switcher"
    >
      <span className="hidden md:flex align-items-center gap-1 pl-2 pr-1 text-xs font-bold theme-muted-text">
        <i className="pi pi-palette text-xs theme-accent-text" />
      </span>
      {APP_THEMES.map((theme) => {
        const isActive = theme.key === themeKey;
        return (
          <button
            key={theme.key}
            type="button"
            onClick={() => onChangeTheme(theme.key)}
            title={`Switch to ${theme.name} theme`}
            className={`theme-switch-btn flex align-items-center gap-1 px-2 py-1 border-round-2xl text-xs font-bold cursor-pointer ${
              isActive ? 'is-active' : ''
            }`}
          >
            <span
              className="w-1rem h-1rem border-circle flex-shrink-0 shadow-1"
              style={{
                background: theme.gradient,
                border: isActive ? '2px solid #ffffff' : '1px solid rgba(15, 23, 42, 0.14)'
              }}
            />
            <span className="hidden sm:inline">{theme.shortName}</span>
          </button>
        );
      })}
    </div>
  );
}
