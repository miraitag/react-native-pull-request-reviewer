import { SEVERITY_LABELS, type FindingStatus, type Severity } from '@rnr/shared';
import { strings } from '../../values/strings.ts';

interface SeverityBadgeProps {
  severity: Severity;
}

export const SeverityBadge = ({ severity }: SeverityBadgeProps) => (
  <span className={`pill ${strings.severityClass[severity]}`}>{SEVERITY_LABELS[severity].toUpperCase()}</span>
);

interface SeverityDotProps {
  severity: Severity | null;
}

export const SeverityDot = ({ severity }: SeverityDotProps) => (
  <span className={`dot ${severity ? strings.severityClass[severity] : ''}`} aria-hidden="true" />
);

interface StatusBadgeProps {
  status: FindingStatus;
}

export const StatusBadge = ({ status }: StatusBadgeProps) => <span className={`pill ${status}`}>{strings.status[status]}</span>;
