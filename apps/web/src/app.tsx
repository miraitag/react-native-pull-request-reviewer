import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { DependenciesProvider } from './core/di/dependencies.provider.tsx';
import { ThemeProvider } from './core/theme/theme.provider.tsx';
import { AppConfigProvider } from './core/config/app-config.provider.tsx';
import { NewReviewScreen } from './presentation/screens/new-review/new-review.screen.tsx';
import { SummaryScreen } from './presentation/screens/summary/summary.screen.tsx';
import { FindingsScreen } from './presentation/screens/findings/findings.screen.tsx';
import { PublishScreen } from './presentation/screens/publish/publish.screen.tsx';
import { SettingsScreen } from './presentation/screens/settings/settings.screen.tsx';

export const App = () => (
  <ThemeProvider>
    <DependenciesProvider>
      <AppConfigProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<NewReviewScreen />} />
          <Route path="/reviews/:id" element={<SummaryScreen />} />
          <Route path="/reviews/:id/findings" element={<FindingsScreen />} />
          <Route path="/reviews/:id/publish" element={<PublishScreen />} />
          <Route path="/settings" element={<SettingsScreen />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
      </AppConfigProvider>
    </DependenciesProvider>
  </ThemeProvider>
);
