import { createTheme } from '@mui/material/styles';

const fontFamily = 'Inter, system-ui, -apple-system, sans-serif';

/** Owner dashboard + public pharmacy website (Phase 2 approved: healthcare green). */
export const publicTheme = createTheme({
  palette: {
    mode: 'light',
    primary: { main: '#0B6E4F' },
    secondary: { main: '#2E7D5B' },
    background: { default: '#F7F9F8', paper: '#FFFFFF' },
    warning: { main: '#B26A00' },
  },
  typography: { fontFamily },
  shape: { borderRadius: 8 },
});

/** Super Admin dashboard (Phase 2 approved: indigo sidebar shell). */
export const adminTheme = createTheme({
  palette: {
    mode: 'light',
    primary: { main: '#3D3B8E' },
    background: { default: '#F4F4F8', paper: '#FFFFFF' },
    warning: { main: '#B26A00' },
  },
  typography: { fontFamily },
  shape: { borderRadius: 8 },
});
