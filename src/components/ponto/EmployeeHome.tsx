import React from 'react';
import { Bell, ChevronRight, CircleCheckBig, MapPin, ScanFace, UsersRound, type LucideIcon } from 'lucide-react';
import { EmployeeTimeClock, type EmployeeClockStep } from './EmployeeTimeClock';
import './employee-home.css';

export interface EmployeeHomeAction {
  id: string;
  label: string;
  icon: LucideIcon;
  onClick: () => void;
  expanded?: boolean;
  controls?: string;
}

export interface EmployeeHomeNavigation extends EmployeeHomeAction {
  active?: boolean;
}

interface EmployeeHomeProps {
  brand: string;
  logo?: string | null;
  variant?: 'kiosk';
  employeeName?: string | null;
  date: string;
  time: string;
  status: string;
  steps?: EmployeeClockStep[] | null;
  timelineMessage?: string;
  location?: string | null;
  actions: EmployeeHomeAction[];
  navigation: EmployeeHomeNavigation[];
  onRegister: () => void;
  registerDisabled?: boolean;
  registerLabel?: string;
  registerIcon?: LucideIcon;
  registerAction?: React.ReactNode;
  beforeRegister?: React.ReactNode;
  headerAction?: React.ReactNode;
  notice?: string;
  children?: React.ReactNode;
  afterActions?: React.ReactNode;
  onSwitchUser?: () => void;
  onNotifications?: () => void;
  unreadNotifications?: boolean;
}

/** Presentation is driven entirely by the active session and available actions. */
export function EmployeeHome({
  brand, logo, variant, employeeName, date, time, status, steps, timelineMessage, location,
  actions, navigation, onRegister, registerDisabled, registerLabel = 'Registrar ponto',
  registerIcon: RegisterIcon = ScanFace, registerAction, beforeRegister, headerAction, notice, children, afterActions,
  onSwitchUser, onNotifications, unreadNotifications,
}: EmployeeHomeProps) {
  const name = employeeName?.trim().split(/\s+/)[0];
  const branded = brand.trim().toLocaleLowerCase('pt-BR') === 'anjolav ponto';
  return (
    <div className={`employee-home${variant === 'kiosk' ? ' employee-home--kiosk' : ''}`}>
      <div className="employee-home__content">
        <header className="employee-home__header">
          <div className="employee-home__brand">
            {logo ? <img className="employee-home__logo" src={logo} alt="" /> : (
              <span className="employee-home__logo employee-home__logo--default" aria-hidden="true">
                <CircleCheckBig size={31} strokeWidth={2.2} />
              </span>
            )}
            <span className="employee-home__brand-name">
              {branded ? <>AnjoLav<span> Ponto</span></> : brand}
            </span>
          </div>
          {headerAction || (onNotifications && (
            <button type="button" className="employee-home__notification" onClick={onNotifications} aria-label="Notificações">
              <Bell size={25} strokeWidth={1.8} aria-hidden="true" />
              {unreadNotifications && <span className="employee-home__notification-dot" aria-label="Há notificações não lidas" />}
            </button>
          ))}
        </header>

        <div className="employee-home__greeting">
          <h1>{name ? `Olá, ${name}!` : 'Olá!'}</h1>
          <p>{date}</p>
        </div>

        <EmployeeTimeClock time={time} status={status} steps={steps} emptyMessage={timelineMessage} beforeAction={beforeRegister}>
          {registerAction || <button className="employee-home__register" type="button" onClick={onRegister} disabled={registerDisabled}>
            <RegisterIcon size={27} strokeWidth={2} aria-hidden="true" />
            <span>{registerLabel}</span>
          </button>}
        </EmployeeTimeClock>

        {location && <p className="employee-home__location"><MapPin size={18} aria-hidden="true" />{location}</p>}
        {notice && <p className="employee-home__notice" role="status">{notice}</p>}
        {children}

        {actions.length > 0 && (
          <section className="employee-home__quick" aria-label="Acesso rápido">
            <h2>Acesso rápido</h2>
            <div className="employee-home__actions" style={{ gridTemplateColumns: `repeat(${Math.min(actions.length, 3)}, minmax(0, 1fr))` }}>
              {actions.map(({ id, label, icon: Icon, onClick, expanded, controls }) => (
                <button type="button" className="employee-home__action" key={id} onClick={onClick} aria-expanded={expanded} aria-controls={controls}>
                  <span className="employee-home__action-icon"><Icon size={26} strokeWidth={1.9} aria-hidden="true" /></span>
                  <span>{label}</span>
                </button>
              ))}
            </div>
          </section>
        )}

        {afterActions}

        {onSwitchUser && (
          <button type="button" className="employee-home__switch" onClick={onSwitchUser}>
            <UsersRound size={27} strokeWidth={1.8} aria-hidden="true" />
            <span>Trocar de usuário</span>
            <ChevronRight size={21} aria-hidden="true" />
          </button>
        )}
      </div>

      {navigation.length > 0 && (
        <nav className="employee-home__navigation" aria-label="Navegação do colaborador">
          <div className="employee-home__navigation-inner">
            {navigation.map(({ id, label, icon: Icon, onClick, active }) => (
              <button type="button" key={id} onClick={onClick} aria-current={active ? 'page' : undefined}
                className={`employee-home__navigation-item${active ? ' is-active' : ''}`}>
                <Icon size={25} strokeWidth={1.8} aria-hidden="true" />
                <span>{label}</span>
              </button>
            ))}
          </div>
        </nav>
      )}
    </div>
  );
}
