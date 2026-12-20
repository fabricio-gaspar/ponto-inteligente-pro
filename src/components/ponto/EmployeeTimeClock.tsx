import React from 'react';
import { Check } from 'lucide-react';
import './employee-time-clock.css';

export interface EmployeeClockStep {
  id: string;
  label: string;
  time: string | null;
}

interface EmployeeTimeClockProps {
  time: string;
  status: string;
  steps?: EmployeeClockStep[] | null;
  emptyMessage?: string;
  beforeAction?: React.ReactNode;
  children: React.ReactNode;
}

function CornerLines({ className }: { className: string }) {
  return (
    <svg className={className} viewBox="0 0 120 120" aria-hidden="true" focusable="false">
      {[42, 57, 72, 87].map((radius) => (
        <circle key={radius} cx="0" cy="0" r={radius} fill="none" />
      ))}
    </svg>
  );
}

/** Visual shell only: callers supply the real clock, punches and action. */
export function EmployeeTimeClock({ time, status, steps, emptyMessage, beforeAction, children }: EmployeeTimeClockProps) {
  return (
    <section className="employee-clock-card" aria-label="Registro de ponto">
      <CornerLines className="employee-clock-card__lines employee-clock-card__lines--top" />
      <CornerLines className="employee-clock-card__lines employee-clock-card__lines--bottom" />
      <div className="employee-clock-card__content">
        <p className="employee-clock-card__status"><span aria-hidden="true" />{status}</p>
        <p className="employee-clock-card__time" aria-label={`Horário ${time}`}>{time}</p>
        {steps && steps.length > 0 ? (
          <ol className="employee-clock-card__timeline" aria-label="Marcações da jornada">
            {steps.map((step) => (
              <li className="employee-clock-card__step" key={step.id}>
                <span className={`employee-clock-card__marker${step.time ? ' is-complete' : ''}`} aria-hidden="true">
                  {step.time && <Check size={14} strokeWidth={3} />}
                </span>
                <span className="employee-clock-card__label">{step.label}</span>
                <span className="employee-clock-card__step-time">{step.time || '--:--'}</span>
              </li>
            ))}
          </ol>
        ) : emptyMessage ? <p className="employee-clock-card__hint">{emptyMessage}</p> : null}
        {beforeAction && <div className="employee-clock-card__before-action">{beforeAction}</div>}
        <div className="employee-clock-card__action">{children}</div>
      </div>
    </section>
  );
}
