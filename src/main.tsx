import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { LangProvider } from './app/i18n';
import { applyTheme, loadTheme } from './app/theme';
import '@fontsource/play/400.css';
import '@fontsource/play/700.css';
import '@fontsource/play/greek-400.css';
import '@fontsource/play/greek-700.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/600.css';
import '@fontsource/jetbrains-mono/greek-400.css';
import './styles/game.css';
import './styles/community.css';

// Set before the first paint so the page never flashes the other theme.
applyTheme(loadTheme());

createRoot(document.getElementById('root')!).render(<StrictMode><LangProvider><App /></LangProvider></StrictMode>);
