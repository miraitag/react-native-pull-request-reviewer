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

export const SeverityDot = ({ severity }: SeverityDotProps) =>
  severity ? (
    <span
      className={`dot ${strings.severityClass[severity]}`}
      role="img"
      aria-label={`Severidad ${SEVERITY_LABELS[severity].toLowerCase()}`}
      title={`Severidad ${SEVERITY_LABELS[severity].toLowerCase()}`}
    />
  ) : (
    <span className="dot" aria-hidden="true" />
  );

interface StatusBadgeProps {
  status: FindingStatus;
}

export const StatusBadge = ({ status }: StatusBadgeProps) => <span className={`pill ${status}`}>{strings.status[status]}</span>;
