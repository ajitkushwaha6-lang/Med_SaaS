import Alert from '@mui/material/Alert';
import Chip from '@mui/material/Chip';
import Container from '@mui/material/Container';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { DemoBadge } from '../components/DemoBadge';

interface PlaceholderPageProps {
  title: string;
  prd: string;
  phase: string;
  /** Full route path as shown in the PRD. */
  routePath: string;
}

export function PlaceholderPage({ title, prd, phase, routePath }: PlaceholderPageProps) {
  return (
    <Container maxWidth="md" sx={{ py: 4 }}>
      <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 2 }}>
        <DemoBadge />
        <Chip size="small" label={prd} color="primary" variant="outlined" />
        <Chip size="small" label={phase} variant="outlined" />
      </Stack>
      <Typography variant="h4" component="h1" gutterBottom>
        {title}
      </Typography>
      <Typography variant="body1" color="text.secondary" sx={{ mb: 2 }}>
        Route <code>{routePath}</code> · PRD {prd} · scheduled for {phase}
      </Typography>
      <Alert severity="info">
        Application scaffolding from Phase 3. Full UI, data and workflows arrive in {phase}.
      </Alert>
    </Container>
  );
}
