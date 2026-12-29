import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CssBaseline from '@mui/material/CssBaseline';
import Toolbar from '@mui/material/Toolbar';
import Typography from '@mui/material/Typography';
import { ThemeProvider } from '@mui/material/styles';
import { Link as RouterLink, Outlet } from 'react-router-dom';
import { DemoBadge } from '../components/DemoBadge';
import { publicNav } from '../routes/nav';
import { publicTheme } from '../theme/themes';

export function PublicShell() {
  return (
    <ThemeProvider theme={publicTheme}>
      <CssBaseline />
      <Box
        component="header"
        sx={{ borderBottom: 1, borderColor: 'divider', bgcolor: 'background.paper' }}
      >
        <Toolbar sx={{ gap: 1, flexWrap: 'wrap' }}>
          <Typography
            variant="h6"
            component={RouterLink}
            to="/"
            sx={{ textDecoration: 'none', color: 'inherit', fontWeight: 700, mr: 1 }}
          >
            Shivam Medical Store
          </Typography>
          <DemoBadge />
          <Box sx={{ flexGrow: 1 }} />
          <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap' }}>
            {publicNav.map((item) => (
              <Button
                key={item.path}
                size="small"
                component={RouterLink}
                to={item.path === '' ? '/' : `/${item.path}`}
                color="inherit"
              >
                {item.title}
              </Button>
            ))}
          </Box>
        </Toolbar>
      </Box>
      <Box component="main">
        <Outlet />
      </Box>
      <Box component="footer" sx={{ bgcolor: 'primary.main', color: '#fff', px: 3, py: 3, mt: 6 }}>
        <Typography variant="body2" sx={{ maxWidth: 720 }}>
          Availability is indicative and maintained by the pharmacy. This website does not provide
          medical advice, diagnosis or treatment.
        </Typography>
        <Typography variant="body2" sx={{ mt: 1, opacity: 0.85 }}>
          © {new Date().getFullYear()} Bizo Pharma demo tenant — DEMO data only, not a real
          pharmacy.
        </Typography>
      </Box>
    </ThemeProvider>
  );
}
